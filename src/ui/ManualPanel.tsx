import { useMemo, useState } from 'react';
import type { ThermalPrinter } from '../printing/printer';
import { drawLabel, drawReceipt } from '../render/draw';
import { labelSizeWarning, renderLabelHtml, type LabelTemplate } from '../render/labels';
import { renderReceiptHtml, type ReceiptData, type ReceiptTemplate } from '../render/receipts';
import { loadReceiptTemplates } from '../data/store';
import { parseReceiptJson, SAMPLE_RECEIPT_JSON } from '../data/receipt-json';
import { RECEIPT_58 } from '../data/defaults';
import { HtmlPreview, Field, Section, Split, SubTabs } from './shared';
import type { Notify, OutputMode } from './types';

/**
 * Manual printing with no data source: type lines of text and print them as a receipt, or type a
 * single product and print its label.
 */
export function ManualPanel({
  printer,
  labelTemplates,
  notify,
  mode,
}: {
  printer: ThermalPrinter;
  labelTemplates: LabelTemplate[];
  notify: Notify;
  mode: OutputMode;
}) {
  return (
    <SubTabs
      tabs={[
        ...(mode === 'receipt' ? [{ id: 'text', label: 'Text receipt', content: <TextReceipt printer={printer} notify={notify} /> }] : []),
        ...(mode === 'label'
          ? [
              {
                id: 'label',
                label: 'One label',
                content: <QuickLabel printer={printer} labelTemplates={labelTemplates} notify={notify} />,
              },
            ]
          : []),
        ...(mode === 'receipt' ? [{ id: 'json', label: 'JSON receipt', content: <JsonReceipt printer={printer} notify={notify} /> }] : []),
      ]}
    />
  );
}

/** Lines of text on paper. "|" splits a line into a left and a right part. */
function TextReceipt({ printer, notify }: { printer: ThermalPrinter; notify: Notify }) {
  const [text, setText] = useState('Main branch\nHello!\nTotal | 12.50');
  const [big, setBig] = useState(false);
  const template: ReceiptTemplate = useMemo(
    () => ({
      ...RECEIPT_58,
      id: 'manual',
      name: 'Manual',
      textSize: big ? 'xlarge' : 'normal',
      header: text.split('\n').filter((l) => l.trim() !== '').map((line) => ({
        text: line.replace(/\s*\|\s*/, '\t'),
        bold: big,
        big,
      })),
      item: [],
      footer: [],
    }),
    [text, big],
  );
  const decimalComma = printer.settings.decimalComma;
  const receiptHtml = useMemo(
    () => renderReceiptHtml(template, { businessName: '', items: [], total: '', payments: [] }),
    [template, decimalComma],
  );

  const print = async () => {
    try {
      const data = { businessName: '', items: [], total: '', payments: [] };
      await printer.printReceipt(await drawReceipt(template, data), 'Text', { kind: 'receipt', template, data });
      notify('Text sent to the printer.', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  return (
    <Split
      left={
    <Section title="Print text">
      <p className="hint">One line per row. Put | between two parts to print one on the left and one on the right.</p>
      <textarea
        rows={6}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.ctrlKey && e.key === 'Enter') void print();
        }}
      />
      <p className="hint">Ctrl+Enter prints.</p>
      <label className="check">
        <input type="checkbox" checked={big} onChange={(e) => setBig(e.target.checked)} /> Large text
      </label>
      <div className="row">
        <button disabled={!printer.canPrint || text.trim() === ''} onClick={() => void print()}>
          Print text (receipt mode)
        </button>
      </div>
    </Section>
      }
      right={<Section title="Preview"><HtmlPreview html={receiptHtml} zoom={1.4} /></Section>}
    />
  );
}

/** One product label typed in by hand. */
function QuickLabel({
  printer,
  labelTemplates,
  notify,
}: {
  printer: ThermalPrinter;
  labelTemplates: LabelTemplate[];
  notify: Notify;
}) {
  const [templateId, setTemplateId] = useState(labelTemplates[0]?.id ?? '');
  const [name, setName] = useState('Demo product');
  const [code, setCode] = useState('000001');
  const [barcode, setBarcode] = useState('');
  const [price, setPrice] = useState('12.50');
  const [copies, setCopies] = useState(1);
  const template = labelTemplates.find((t) => t.id === templateId) ?? labelTemplates[0];
  const data = { name, code, barcode: barcode || undefined, price: price || undefined };
  const decimalComma = printer.settings.decimalComma;
  const html = useMemo(() => (template ? renderLabelHtml(template, data) : ''), [template, name, code, barcode, price, decimalComma]);

  const print = async () => {
    if (!template) return;
    try {
      const canvas = await drawLabel(template, data);
      const n = Math.max(1, copies);
      await printer.printLabels([canvas], n, `Label: ${name}`, { kind: 'label', templateId: template.id, data, copies: n });
      notify(`${n} label(s) sent to the printer.`, 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  return (
    <Split
      left={
    <Section title="Print one label">
      <div className="grid">
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Code">
          <input value={code} onChange={(e) => setCode(e.target.value)} />
        </Field>
        <Field label="Barcode (13 digits, optional)" hint="Left empty, a barcode is made from the code. A scanner ends its scan with Enter, which prints the label.">
          <input
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void print();
              }
            }}
          />
        </Field>
        <Field label="Price (€)">
          <input value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        <Field label="Design">
          <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            {labelTemplates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Copies">
          <input type="number" min={1} max={999} value={copies} onChange={(e) => setCopies(Number(e.target.value) || 1)} />
        </Field>
      </div>
      <div className="row">
        <button disabled={!printer.canPrint || !template} onClick={() => void print()}>
          Print label (label mode)
        </button>
      </div>
    </Section>
      }
      right={
        <Section title="Preview">
          <HtmlPreview html={html} zoom={3} />
          {template && labelSizeWarning(template, printer.settings) && (
            <p className="warning">{labelSizeWarning(template, printer.settings)}</p>
          )}
        </Section>
      }
    />
  );
}

/** A receipt pasted as JSON, for an order from another system. */
function JsonReceipt({ printer, notify }: { printer: ThermalPrinter; notify: Notify }) {
  const [text, setText] = useState(SAMPLE_RECEIPT_JSON);
  const [problem, setProblem] = useState<string | null>(null);
  const templates = useMemo(() => loadReceiptTemplates(), []);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const design = templates.find((t) => t.id === templateId) ?? templates[0] ?? RECEIPT_58;
  const decimalComma = printer.settings.decimalComma;
  const preview = useMemo(() => {
    try {
      return renderReceiptHtml(design, parseReceiptJson(text));
    } catch {
      return null;
    }
  }, [design, text, decimalComma]);

  const print = async () => {
    let receipt: ReceiptData;
    try {
      receipt = parseReceiptJson(text);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
      return;
    }
    setProblem(null);
    try {
      await printer.printReceipt(await drawReceipt(design, receipt), 'JSON receipt', { kind: 'receipt', template: design, data: receipt });
      notify('Receipt sent to the printer.', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  return (
    <Split
      left={
        <Section title="Receipt from JSON">
          <p className="hint">Paste a receipt in the format shown. Items and payments are lists; amounts are text.</p>
          <Field label="Receipt design">
            <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
          <textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} />
          {problem && <p className="warning">{problem}</p>}
          <div className="row">
            <button disabled={!printer.canPrint || text.trim() === ''} onClick={() => void print()}>
              Print receipt
            </button>
          </div>
        </Section>
      }
      right={
        <Section title="Preview">
          {preview ? <HtmlPreview html={preview} zoom={1.4} /> : <p className="warning">Fix the JSON to see the preview.</p>}
        </Section>
      }
    />
  );
}
