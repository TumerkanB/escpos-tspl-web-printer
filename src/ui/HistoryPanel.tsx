import { useState } from 'react';
import type { ThermalPrinter } from '../printing/printer';
import { clearHistory, loadHistory, type HistoryEntry, type ReprintPayload } from '../data/history';
import { loadLabelTemplates } from '../data/store';
import { drawLabel, drawReceipt } from '../render/draw';
import { Section, Split } from './shared';
import { downloadBlob } from './download';
import type { Notify } from './types';

/** What was sent to the printer, newest first. Pick a row to see its details and print it again. */
export function HistoryPanel({ printer, notify }: { printer: ThermalPrinter; notify: Notify }) {
  const [entries, setEntries] = useState<HistoryEntry[]>(loadHistory);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = entries.find((e) => e.id === selectedId) ?? null;
  const lastRepeatable = entries.find((e) => e.payload) ?? null;

  const reprint = async (entry: HistoryEntry) => {
    const payload = entry.payload as ReprintPayload | undefined;
    if (!payload) return;
    try {
      if (payload.kind === 'receipt') {
        await printer.printReceipt(await drawReceipt(payload.template, payload.data), entry.title, payload);
      } else {
        const template = loadLabelTemplates().find((t) => t.id === payload.templateId);
        if (!template) throw new Error('The label design of this job no longer exists.');
        await printer.printLabels([await drawLabel(template, payload.data)], payload.copies, entry.title, payload);
      }
      notify('Sent to the printer again.', 'ok');
      setEntries(loadHistory());
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const selectedPayload = selected?.payload as ReprintPayload | undefined;

  return (
    <Split
      left={
        <Section title="Print history">
          <div className="row">
            <button
              onClick={() => {
                if (!window.confirm('Clear all print history? This cannot be undone.')) return;
                clearHistory();
                setEntries([]);
                setSelectedId(null);
              }}
              disabled={entries.length === 0}
            >
              Clear history
            </button>
            <button onClick={() => setEntries(loadHistory())}>Refresh</button>
            <button
              disabled={entries.length === 0}
              onClick={() => {
                const header = ['Time', 'Type', 'What', 'Copies', 'Result', 'Error'];
                const rows = entries.map((e) => [new Date(e.at).toISOString(), e.kind, e.title, String(e.copies), e.ok ? 'Sent' : 'Failed', e.error ?? '']);
                const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
                downloadBlob(new Blob([csv], { type: 'text/csv' }), 'print-history.csv');
              }}
            >
              Export CSV
            </button>
            <button disabled={!printer.connected || !lastRepeatable} onClick={() => lastRepeatable && void reprint(lastRepeatable)}>
              Repeat last job
            </button>
          </div>
          {entries.length === 0 ? (
            <p className="hint">Nothing printed yet.</p>
          ) : (
            <table className="history">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Type</th>
                  <th>What</th>
                  <th>Copies</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className={e.id === selectedId ? 'picked' : ''} onClick={() => setSelectedId(e.id)}>
                    <td>{new Date(e.at).toLocaleString()}</td>
                    <td>{e.kind}</td>
                    <td>{e.title}</td>
                    <td>{e.copies}</td>
                    <td className={e.ok ? 'ok-text' : 'error-text'}>{e.ok ? 'Sent' : `Failed: ${e.error ?? ''}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      }
      right={
        <Section title="Details">
          {!selected ? (
            <p className="hint">Pick a row to see its details.</p>
          ) : (
            <>
              <dl className="details">
                <dt>Time</dt>
                <dd>{new Date(selected.at).toLocaleString()}</dd>
                <dt>Type</dt>
                <dd>{selected.kind}</dd>
                <dt>What</dt>
                <dd>{selected.title}</dd>
                <dt>Copies</dt>
                <dd>{selected.copies}</dd>
                <dt>Result</dt>
                <dd className={selected.ok ? 'ok-text' : 'error-text'}>{selected.ok ? 'Sent' : `Failed: ${selected.error ?? ''}`}</dd>
              </dl>
              <div className="row">
                <button className="primary" disabled={!selectedPayload || !printer.connected} onClick={() => void reprint(selected)}>
                  Print again
                </button>
              </div>
              {!selectedPayload && (
                <p className="hint">This job kept no data (for example a spreadsheet run), so it cannot be printed again.</p>
              )}
            </>
          )}
        </Section>
      }
    />
  );
}
