import { useEffect, useMemo, useRef, useState } from 'react';
import { formatEta, LabelJob, type JobState } from '../printing/jobs';
import type { ThermalPrinter } from '../printing/printer';
import { drawLabel, fitLabel } from '../render/draw';
import type { LabelData, LabelTemplate } from '../render/labels';
import { priceChanges, readTable, rowsToLabels, withSerials, type ColumnMap, type RowIssue, type Table } from '../data/table';
import { downloadBlob } from './download';
import { toCsv } from '../data/csv';
import { labelSizeWarning } from '../render/labels';
import { Field, HtmlPreview, Section, Split } from './shared';
import type { Notify } from './types';

const FIELDS: Array<{ key: keyof ColumnMap; label: string; required?: boolean; guess: RegExp }> = [
  { key: 'name', label: 'Name', required: true, guess: /name|product|item|title|description/i },
  { key: 'code', label: 'Code', required: true, guess: /code|sku|item.?no|article|internal/i },
  { key: 'barcode', label: 'Barcode', guess: /barcode|ean|bar.?kod/i },
  { key: 'brand', label: 'Brand', guess: /brand|make|manufacturer/i },
  { key: 'price', label: 'Price', guess: /price|rrp/i },
  { key: 'oldPrice', label: 'Old price (struck through)', guess: /old|compare|was|original/i },
  { key: 'discount', label: 'Discount text (e.g. -10%)', guess: /discount/i },
  { key: 'copies', label: 'Copies (number per row)', guess: /copies|quantity|qty|labels/i },
  { key: 'shelfDays', label: 'Shelf life in days (adds an expiry date)', guess: /shelf|expir/i },
];

/** A column title with the first row's value after it, so the right column is easy to spot. */
function sampleLabel(table: Table, header: string): string {
  const value = (table.rows[0]?.[table.headers.indexOf(header)] ?? '').trim();
  return value ? `${header} (e.g. ${value.length > 24 ? `${value.slice(0, 24)}…` : value})` : header;
}

/** Picks a column for each field by its title (name, code, price …). The user can change any choice. */
function guessMap(headers: string[]): ColumnMap {
  const map: Partial<Record<keyof ColumnMap, string>> = {};
  for (const field of FIELDS) {
    const hit = headers.find((h) => field.guess.test(h) && !Object.values(map).includes(h));
    if (hit) map[field.key] = hit;
  }
  return { name: map.name ?? '', code: map.code ?? '', ...map };
}

/** Prints a label for every row of a spreadsheet (.xlsx) or CSV file. */
export function ExcelPanel({
  printer,
  labelTemplates,
  notify,
}: {
  printer: ThermalPrinter;
  labelTemplates: LabelTemplate[];
  notify: Notify;
}) {
  const [table, setTable] = useState<Table | null>(null);
  const [fileName, setFileName] = useState('');
  const [map, setMap] = useState<ColumnMap>({ name: '', code: '' });
  const [templateId, setTemplateId] = useState(labelTemplates[0]?.id ?? '');
  const [defaultCopies, setDefaultCopies] = useState(1);
  const [job, setJob] = useState<JobState | null>(null);
  const jobRef = useRef<LabelJob | null>(null);
  const [previewWarnings, setPreviewWarnings] = useState<string[]>([]);
  const [filterColumn, setFilterColumn] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [serialStart, setSerialStart] = useState('');
  const [serialStep, setSerialStep] = useState('1');
  const [previous, setPrevious] = useState<Table | null>(null);
  const [priceKey, setPriceKey] = useState('');
  const [priceColumn, setPriceColumn] = useState('');
  const [priceOnly, setPriceOnly] = useState(false);

  const template = labelTemplates.find((t) => t.id === templateId) ?? labelTemplates[0];
  const { labels, copies, issues } = useMemo(() => {
    if (!table) return { labels: [] as LabelData[], copies: [] as number[], issues: [] as RowIssue[] };
    const filter = filterColumn && filterValue ? { column: filterColumn, value: filterValue } : undefined;
    const result =
      priceOnly && previous && priceKey && priceColumn
        ? priceChanges(previous, table, priceKey, priceColumn, map, defaultCopies, filter)
        : rowsToLabels(table, map, defaultCopies, filter);
    let out = result.labels;
    const outCopies = result.copies;
    const start = Number(serialStart);
    if (serialStart.trim() !== '' && Number.isFinite(start)) {
      out = withSerials(out, start, Number(serialStep) || 1);
    }
    return { labels: out, copies: outCopies, issues: result.issues };
  }, [table, map, defaultCopies, filterColumn, filterValue, serialStart, serialStep, previous, priceKey, priceColumn, priceOnly]);
  const [previewHtml, setPreviewHtml] = useState('');
  useEffect(() => {
    let cancelled = false;
    if (!template || !labels[0]) {
      setPreviewHtml('');
      setPreviewWarnings([]);
      return;
    }
    void fitLabel(template, labels[0]).then((fit) => {
      if (cancelled) return;
      setPreviewHtml(fit.html);
      setPreviewWarnings(fit.warnings);
    });
    return () => {
      cancelled = true;
    };
  }, [template, labels, printer.settings.decimalComma]);
  const total = copies.reduce((sum, n) => sum + n, 0);
  const categoryCounts = useMemo(() => {
    if (!table || !filterColumn) return [] as Array<[string, number]>;
    const index = table.headers.indexOf(filterColumn);
    if (index < 0) return [] as Array<[string, number]>;
    const counts = new Map<string, number>();
    for (const row of table.rows) {
      const value = (row[index] ?? '').trim();
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 30);
  }, [table, filterColumn]);
  const duplicateCodes = useMemo(() => {
    const seen = new Map<string, number>();
    for (const l of labels) seen.set(l.code, (seen.get(l.code) ?? 0) + 1);
    return [...seen].filter(([, n]) => n > 1).map(([code]) => code);
  }, [labels]);
  const canPrint = Boolean(table && template && labels.length > 0 && map.name && map.code && printer.canPrint);

  const load = async (file: File | undefined) => {
    if (!file) return;
    try {
      const loaded = await readTable(file);
      setTable(loaded);
      setFileName(file.name);
      setMap(guessMap(loaded.headers));
      setFilterColumn('');
      setFilterValue('');
      setPrevious(null);
      setPriceKey('');
      setPriceColumn('');
      setPriceOnly(false);
      notify(`${loaded.rows.length} row(s) read from ${file.name}.`, 'info');
    } catch (err) {
      notify(`The file could not be read: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const startJob = async () => {
    if (!template) return;
    const items = labels.map((label, i) => ({ draw: () => drawLabel(template, label), copies: copies[i]! }));
    const next = new LabelJob(items, printer, `Excel: ${fileName}`, 10, setJob);
    jobRef.current = next;
    await next.start();
    if (next.snapshot.status === 'done') notify(`${next.snapshot.total} label(s) sent to the printer.`, 'ok');
    if (next.snapshot.status === 'failed') notify(`Printing stopped: ${next.snapshot.error ?? 'unknown error'}. Press Resume to continue.`, 'error');
  };
  const resumeJob = async () => {
    if (!jobRef.current) return;
    await jobRef.current.resume();
    if (jobRef.current.snapshot.status === 'done') notify('All labels sent to the printer.', 'ok');
    if (jobRef.current.snapshot.status === 'failed') notify(`Printing stopped again: ${jobRef.current.snapshot.error ?? ''}`, 'error');
  };
  const loadPrevious = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPrevious(await readTable(file));
      setPriceOnly(true);
      notify(`Previous price list read: ${file.name}`, 'info');
    } catch (err) {
      notify(`The file could not be read: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const downloadSample = () => {
    const csv = 'Name,Code,Barcode,Price,Copies\r\nCoffee 250 g,000123,,4.90,2\r\nGreen tea,000124,,3.20,1\r\n';
    downloadBlob(new Blob([csv], { type: 'text/csv' }), 'sample-products.csv');
  };

  const downloadLabelsCsv = () => {
    const header = ['Name', 'Code', 'Barcode', 'Price', 'Old price', 'Discount', 'Expiry', 'Serial', 'Copies'];
    const rows = labels.map((l, i) => [l.name, l.code, l.barcode ?? '', l.price ?? '', l.oldPrice ?? '', l.discount ?? '', l.expiry ?? '', l.serial ?? '', String(copies[i] ?? 1)]);
    downloadBlob(new Blob([toCsv([header, ...rows])], { type: 'text/csv' }), 'labels-to-print.csv');
  };

  const downloadLeftOut = () => {
    if (!table) return;
    const header = ['Row', 'Reason', ...table.headers];
    const lines = issues.map((i) => [String(i.row), i.message, ...(table.rows[i.row - 1] ?? [])]);
    downloadBlob(new Blob([toCsv([header, ...lines])], { type: 'text/csv' }), 'rows-left-out.csv');
  };

  const running = job?.status === 'running';
  const canResume = job?.status === 'paused' || job?.status === 'failed';
  const sizeWarning = template ? labelSizeWarning(template, printer.settings) : null;

  return (
    <Split
      left={
    <Section title="Print from Excel or CSV">
      <p className="hint">
        Choose an .xlsx or .csv file. The first row holds the column titles. Each row becomes one label (or several, with
        a copies column).
      </p>
      <label className="file-button">
        Choose a spreadsheet or CSV file
        <input
          type="file"
          accept=".xlsx,.csv,.txt"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void load(file);
          }}
        />
      </label>
      {!table && (
        <div className="row">
          <button onClick={downloadSample}>Download a sample CSV</button>
        </div>
      )}
      {table && (
        <>
          <p className="hint">
            {fileName}: {table.rows.length} row(s), {table.headers.length} column(s). Check the columns below.
          </p>
          <div className="grid">
            {FIELDS.map((field) => (
              <Field key={field.key} label={field.label + (field.required ? ' *' : '')}>
                <select value={map[field.key] ?? ''} onChange={(e) => setMap({ ...map, [field.key]: e.target.value })}>
                  <option value="">— not used —</option>
                  {table.headers.map((h) => (
                    <option key={h} value={h}>
                      {sampleLabel(table, h)}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
            <Field label="Design">
              <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                {labelTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Copies per row (if no copies column)">
              <input type="number" min={1} max={999} value={defaultCopies} onChange={(e) => setDefaultCopies(Number(e.target.value) || 1)} />
            </Field>
          </div>
          <div className="grid">
            <Field label="Only rows where this column...">
              <select
                value={filterColumn}
                onChange={(e) => {
                  const v = e.target.value;
                  setFilterColumn(v);
                  if (!v) setFilterValue('');
                }}
              >
                <option value="">— no filter —</option>
                {table.headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="...equals this value">
              <input value={filterValue} disabled={!filterColumn} onChange={(e) => setFilterValue(e.target.value)} />
            </Field>
            <Field label="Serial number: first" hint="Leave empty for none. Put {serial} in a design to print it.">
              <input value={serialStart} onChange={(e) => setSerialStart(e.target.value)} />
            </Field>
            <Field label="Serial number: step">
              <input value={serialStep} onChange={(e) => setSerialStep(e.target.value)} />
            </Field>
            <Field label="Previous price list (optional)" hint="Choose the older file to print only the rows whose price changed.">
              <input
                type="file"
                accept=".xlsx,.csv,.txt"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void loadPrevious(file);
                }}
              />
            </Field>
            {previous && (
              <>
                <Field label="Key column (in both files)">
                  <select value={priceKey} onChange={(e) => setPriceKey(e.target.value)}>
                    <option value="">— choose —</option>
                    {table.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Price column">
                  <select value={priceColumn} onChange={(e) => setPriceColumn(e.target.value)}>
                    <option value="">— choose —</option>
                    {table.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </Field>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={priceOnly}
                    disabled={!priceKey || !priceColumn}
                    onChange={(e) => setPriceOnly(e.target.checked)}
                  />{' '}
                  Print only changed prices (choose the key and price columns first)
                </label>
              </>
            )}
          </div>
          {filterColumn && categoryCounts.length > 0 && (
            <div>
              <p className="hint">Rows per value in {filterColumn}. Click a value to filter by it.</p>
              <div className="row">
                {categoryCounts.map(([value, n]) => (
                  <button key={value || '(empty)'} onClick={() => setFilterValue(value)}>
                    {value || '(empty)'} · {n}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="hint">
            {labels.length} label(s) from {table.rows.length} row(s), {total} to print.
          </p>
          <div className="row">
            <button disabled={!canPrint || running} onClick={() => void startJob()}>
              Print {total} label(s)
            </button>
            <button disabled={labels.length === 0} onClick={downloadLabelsCsv}>
              Download as CSV
            </button>
            <button disabled={!running} onClick={() => jobRef.current?.pause()}>
              Pause after this batch
            </button>
            <button disabled={!canResume} onClick={() => void resumeJob()}>
              Resume
            </button>
            <button disabled={!running && !canResume} onClick={() => jobRef.current?.cancel()}>
              Cancel
            </button>
          </div>
          {job && (
            <div className="progress">
              <div style={{ width: `${job.total ? (job.done / job.total) * 100 : 0}%` }} />
              <span>
                {job.status}: {job.done} of {job.total} label(s) printed
                {job.status === 'running' && job.etaSeconds !== undefined ? ` · about ${formatEta(job.etaSeconds)} left` : ''}
                {job.error ? ` · ${job.error}` : ''}
              </span>
            </div>
          )}
        </>
      )}
    </Section>
      }
      right={
        <Section title="Preview">
          {previewHtml ? (
            <HtmlPreview html={previewHtml} zoom={3} />
          ) : (
            <p className="empty">{table ? 'No label yet. Choose the Name and Code columns.' : 'Choose a file to see the first label here.'}</p>
          )}
          {sizeWarning && <p className="warning">{sizeWarning}</p>}
          {previewWarnings.map((w, i) => (
            <p key={`${i}-${w}`} className="warning">{w}</p>
          ))}
          {duplicateCodes.map((code) => (
            <p key={code} className="warning">Code {code} appears more than once. Check the rows before printing.</p>
          ))}
          {issues.length > 0 && (
            <>
              <h3>Rows left out ({issues.length})</h3>
              {issues.slice(0, 50).map((i) => (
                <p key={`${i.row}-${i.message}`} className="warning">Row {i.row}: {i.message}</p>
              ))}
            </>
          )}
          {issues.length > 0 && (
            <div className="row">
              <button onClick={downloadLeftOut}>Download rows left out (CSV)</button>
            </div>
          )}
        </Section>
      }
    />
  );
}
