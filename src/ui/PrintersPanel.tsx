import { useState } from 'react';
import type { PrinterHub, PrinterRole } from '../printing/hub';
import { Field, Section } from './shared';
import type { Notify, OutputMode } from './types';

const ROLE_TEXT: Record<PrinterRole, string> = {
  label: 'Labels',
  receipt: 'Receipts',
  both: 'Receipts and labels',
};

/**
 * Saved printers: add, name and connect them once. Each job goes to the default printer for its
 * role, so nobody picks a printer on every print. A printer can also get a copy of every job
 * (for example the POS receipt and a kitchen copy at the same time).
 */
export function PrintersPanel({ hub, notify, mode }: { hub: PrinterHub; notify: Notify; mode: OutputMode }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState<PrinterRole>(mode);
  // Only the printers of the current mode; a one-printer-for-both entry shows in either.
  const printers = hub.list().filter((p) => p.role === mode || p.role === 'both');
  const total = hub.list().length;

  const add = () => {
    const id = hub.add(name || `Printer ${total + 1}`, role);
    setName('');
    notify('Printer added. Press Connect on its card to choose the USB printer.', 'info');
    return id;
  };

  const connect = async (id: string) => {
    try {
      await hub.connect(id);
      notify('Printer connected.', 'ok');
    } catch (err) {
      if (err instanceof Error && err.name === 'NotFoundError') return; // the picker was closed
      notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  return (
    <>
      <Section title="Add a printer">
        <p className="hint">
          {mode === 'receipt'
            ? 'Add one printer per roll, for example a 58 mm printer at the till and an 80 mm printer in the kitchen.'
            : 'Add one printer per label size, for example one for shelf labels and one for parcel labels.'}{' '}
          Each printer keeps its own settings.
        </p>
        <div className="grid">
          <Field label="Name">
            <input value={name} placeholder={`Printer ${total + 1}`} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Used for">
            <select value={role} onChange={(e) => setRole(e.target.value as PrinterRole)}>
              <option value={mode}>{ROLE_TEXT[mode]}</option>
              <option value="both">Receipts and labels (one printer)</option>
            </select>
          </Field>
        </div>
        <div className="row">
          <button className="primary" onClick={add}>
            Add printer
          </button>
        </div>
      </Section>

      {printers.length === 0 && <p className="empty">No {mode} printers yet. Add one above.</p>}

      {printers.map((entry) => {
        const live = hub.printer(entry.id);
        const others = printers.filter((p) => p.id !== entry.id);
        return (
          <Section key={entry.id} title={`${entry.name} · ${ROLE_TEXT[entry.role]}`}>
            <div className="row">
              <span className={`badge ${live?.connected ? 'good' : 'idle'}`}>{live?.connected ? 'Connected' : 'Not connected'}</span>
              {entry.isDefault && <span className="badge good">Default</span>}
              <span className="hint">
                {mode === 'receipt'
                  ? `Roll ${entry.settings.paperMm} mm`
                  : `Label ${entry.settings.labelWidthMm} × ${entry.settings.labelHeightMm} mm`}
              </span>
            </div>
            <div className="grid">
              <Field label="Name">
                <input
                  defaultValue={entry.name}
                  onBlur={(e) => {
                    const trimmed = e.target.value.trim();
                    if (!trimmed) {
                      e.target.value = entry.name;
                      return;
                    }
                    if (trimmed !== entry.name) hub.update(entry.id, { name: trimmed });
                  }}
                />
              </Field>
              <Field label="Used for">
                <select value={entry.role} onChange={(e) => hub.update(entry.id, { role: e.target.value as PrinterRole })}>
                  <option value="receipt">Receipts</option>
                  <option value="label">Labels</option>
                  <option value="both">Receipts and labels</option>
                </select>
              </Field>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={entry.isDefault}
                onChange={(e) => hub.update(entry.id, { isDefault: e.target.checked })}
              />{' '}
              Default printer for {entry.role === 'both' ? 'receipts and labels' : entry.role === 'label' ? 'labels' : 'receipts'}
            </label>

            {others.length > 0 && (
              <div>
                <h3>Also print a copy on</h3>
                <p className="hint">Every job sent to this printer is printed on these at the same time, for example a kitchen copy.</p>
                {others.map((other) => (
                  <label key={other.id} className="check">
                    <input
                      type="checkbox"
                      checked={(entry.mirrorIds ?? []).includes(other.id)}
                      onChange={(e) => {
                        const current = entry.mirrorIds ?? [];
                        hub.setClones(entry.id, e.target.checked ? [...current, other.id] : current.filter((c) => c !== other.id));
                      }}
                    />{' '}
                    {other.name}
                  </label>
                ))}
              </div>
            )}

            <div className="row">
              {live?.connected ? (
                <button onClick={() => hub.disconnect(entry.id)}>Disconnect</button>
              ) : (
                <button className="primary" onClick={() => void connect(entry.id)}>
                  Connect
                </button>
              )}
              <button
                className="danger"
                onClick={() => {
                  if (!window.confirm(`Remove "${entry.name}"? Its saved settings are removed too.`)) return;
                  hub.remove(entry.id);
                }}
              >
                Remove
              </button>
            </div>
          </Section>
        );
      })}
    </>
  );
}
