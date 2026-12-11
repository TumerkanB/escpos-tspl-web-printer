import { useEffect, useMemo, useState } from 'react';
import type { PrinterSettings, ThermalPrinter } from '../printing/printer';
import { applyBackup, buildBackup, parseBackup } from '../data/backup';
import { downloadBlob } from './download';
import { DriverHelp } from './DriverHelp';
import { currentLanguage, languages, setLanguage, t } from '../i18n';
import { deleteProfile, loadProfiles, saveProfile } from '../data/profiles';
import { clearErrors, loadErrors, subscribeErrors } from '../data/errorlog';
import { diagnosticsText } from '../data/diagnostics';
import { isWebUsbSupported } from '../printing/usb';
import { Field, HtmlPreview, Section, Split, SubTabs } from './shared';
import { LABEL_TEMPLATES, RECEIPT_TEMPLATES, SAMPLE_LABEL, SAMPLE_RECEIPT } from '../data/defaults';
import { renderLabelHtml } from '../render/labels';
import { renderReceiptHtml } from '../render/receipts';
import type { Notify, OutputMode } from './types';

/** Roll, head and label settings, plus backup and restore. Saved on this computer. */
export function SettingsPanel({
  printer,
  settings,
  onChange,
  notify,
  mode,
}: {
  printer: ThermalPrinter;
  settings: PrinterSettings;
  onChange: (next: PrinterSettings) => void;
  notify: Notify;
  mode: OutputMode;
}) {
  const [draft, setDraft] = useState(settings);
  const [profileName, setProfileName] = useState('');
  const [profiles, setProfiles] = useState(loadProfiles);
  const [errors, setErrors] = useState(loadErrors);

  useEffect(() => subscribeErrors(() => setErrors(loadErrors())), []);

  const copyDiagnostics = async () => {
    const text = diagnosticsText({
      appVersion: 'Thermelo 0.1.0',
      browser: navigator.userAgent,
      webUsb: isWebUsbSupported(),
      connected: printer.connected,
      deviceName: printer.deviceName,
      settings: printer.settings,
      errors,
    });
    try {
      await navigator.clipboard.writeText(text);
      notify('Diagnostics copied. Paste them into your message to support.', 'ok');
    } catch {
      notify('Could not copy automatically. Select the text in the error list instead.', 'error');
    }
  };
  const set = <K extends keyof PrinterSettings>(key: K, value: PrinterSettings[K]) => {
    // Changing the printer's settings mid-batch would change the output halfway through.
    if (printer.busy) {
      notify('Settings are locked while a print runs. Change them when it finishes.', 'info');
      return;
    }
    setDraft({ ...draft, [key]: value });
  };
  // An empty number field is ignored, so clearing it while typing does not jump to 0.
  const num = (key: keyof PrinterSettings) => (e: { target: { value: string } }) => {
    if (e.target.value.trim() !== '') set(key, Number(e.target.value) as never);
  };

  // Changes apply at once: the printer, the previews on every page, and the saved settings all follow the form.
  useEffect(() => {
    if (JSON.stringify(draft) === JSON.stringify(settings)) return;
    printer.settings = draft;
    onChange(draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  const exportBackup = () => {
    const backup = buildBackup(printer.settings);
    downloadBlob(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }), `thermelo-backup-${new Date().toISOString().slice(0, 10)}.json`);
    notify('Backup downloaded.', 'ok');
  };

  const importBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const backup = parseBackup(await file.text());
      applyBackup(backup, (s) => {
        printer.settings = s;
      });
      notify('Backup restored. Reloading…', 'ok');
      setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const receiptHtml = useMemo(
    () => renderReceiptHtml({ ...RECEIPT_TEMPLATES[0]!, paperMm: draft.paperMm === 80 ? 80 : 58 }, SAMPLE_RECEIPT),
    [draft.paperMm, settings.decimalComma],
  );
  const labelHtml = useMemo(
    () => renderLabelHtml({ ...LABEL_TEMPLATES[0]!, widthMm: draft.labelWidthMm, heightMm: draft.labelHeightMm }, SAMPLE_LABEL),
    [draft.labelWidthMm, draft.labelHeightMm, settings.decimalComma],
  );

  return (
    <SubTabs
      tabs={[
        {
          id: 'printer',
          label: 'Printer',
          content: (
            <Split
              left={
                <>
      <Section title="Printer settings">
        <h3>Paper and labels</h3>
        <div className="grid">
          {mode === 'receipt' && (<Field label="Receipt roll" hint="58 mm rolls print 48 mm wide; 80 mm rolls 72 mm.">
            <select value={draft.paperMm} onChange={(e) => set('paperMm', Number(e.target.value) === 80 ? 80 : 58)}>
              <option value={58}>58 mm</option>
              <option value={80}>80 mm</option>
            </select>
          </Field>)}
          <Field label="Print head width (mm)" hint="48 on a PT260.">
            <input type="number" min={20} max={120} value={draft.headWidthMm} onChange={num('headWidthMm')} />
          </Field>
          {mode === 'label' && (<Field label="Label width (mm)">
            <input type="number" min={10} max={120} value={draft.labelWidthMm} onChange={num('labelWidthMm')} />
          </Field>)}
          {mode === 'label' && (<Field label="Label height (mm)">
            <input type="number" min={10} max={120} value={draft.labelHeightMm} onChange={num('labelHeightMm')} />
          </Field>)}
          {mode === 'label' && (<Field label="Gap between labels (mm)">
            <input type="number" min={0} max={10} step={0.5} value={draft.labelGapMm} onChange={num('labelGapMm')} />
          </Field>)}
          {mode === 'label' && (<Field label="Shift labels left (−) / right (+) (mm)">
            <input type="number" min={-20} max={20} step={0.5} value={draft.labelOffsetXMm} onChange={num('labelOffsetXMm')} />
          </Field>)}
          {mode === 'label' && (<Field label="Shift labels up (−) / down (+) (mm)">
            <input type="number" min={-20} max={20} step={0.5} value={draft.labelOffsetYMm} onChange={num('labelOffsetYMm')} />
          </Field>)}
        </div>
        {mode === 'label' && <h3>Print quality</h3>}
        <div className="grid">
          {mode === 'label' && (<Field label="Darkness (0–15)">
            <input type="number" min={0} max={15} value={draft.density} onChange={num('density')} />
          </Field>)}
          {mode === 'label' && (<Field label="Speed (1–6, lower is darker)">
            <input type="number" min={1} max={6} value={draft.speed} onChange={num('speed')} />
          </Field>)}
        </div>
        <h3>Options</h3>
        {mode === 'label' && (<label className="check">
          <input type="checkbox" checked={draft.labelRotate180} onChange={(e) => set('labelRotate180', e.target.checked)} /> Turn labels 180°
          (use if they come out upside down)
        </label>)}
        <div className="grid">
          {mode === 'receipt' && (<Field label="Blank lines after a receipt">
            <input type="number" min={0} max={12} value={draft.feedLines} onChange={num('feedLines')} />
          </Field>)}
        </div>
        {mode === 'receipt' && (<label className="check">
          <input type="checkbox" checked={draft.cutAfterReceipt} onChange={(e) => set('cutAfterReceipt', e.target.checked)} /> Cut the paper after a receipt
        </label>)}
        <label className="check">
          <input type="checkbox" checked={draft.ditherImages} onChange={(e) => set('ditherImages', e.target.checked)} /> Dither pictures (keeps detail on thermal paper)
        </label>
        <label className="check">
          <input type="checkbox" checked={draft.decimalComma} onChange={(e) => set('decimalComma', e.target.checked)} /> Decimal comma (1234,50) in printed numbers
        </label>
        <label className="check">
          <input type="checkbox" checked={draft.dryRun} onChange={(e) => set('dryRun', e.target.checked)} /> Dry run: build and record jobs, send nothing to the printer
        </label>
        <label className="check">
          <input type="checkbox" checked={draft.confirmEmbedded} onChange={(e) => set('confirmEmbedded', e.target.checked)} /> Ask before embedded prints from other sites
        </label>
        <div className="row">
          <span className="hint">Changes are applied and saved on this computer as you make them.</span>
        </div>
      </Section>

                </>
              }
              right={
        <>
          {mode === 'receipt' && (<Section title="Live preview: receipt">
            <p className="hint">Sample receipt at the roll width selected here.</p>
            <HtmlPreview html={receiptHtml} zoom={1.4} />
          </Section>)}
          {mode === 'label' && (<Section title="Live preview: label">
            <p className="hint">Label at the size typed here. Use Test &amp; calibration to check its position on paper.</p>
            <HtmlPreview html={labelHtml} zoom={3} />
          </Section>)}
        </>
              }
            />
          ),
        },
        { id: 'profiles', label: 'Profiles', content: <>
      <Section title="Printer profiles">
        <p className="hint">A profile is a named set of these settings, for example one per printer. Loading one applies it at once.</p>
        <div className="row">
          <Field label="Profile name">
            <input value={profileName} onChange={(e) => setProfileName(e.target.value)} />
          </Field>
          <button
            onClick={() => {
              try {
                saveProfile(profileName, draft);
                setProfiles(loadProfiles());
                notify(`Profile "${profileName.trim()}" saved.`, 'ok');
              } catch (err) {
                notify(err instanceof Error ? err.message : String(err), 'error');
              }
            }}
          >
            Save as profile
          </button>
        </div>
        {profiles.length === 0 ? (
          <p className="hint">No profiles yet.</p>
        ) : (
          <table className="history">
            <tbody>
              {profiles.map((p) => (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td>
                    <button
                      onClick={() => {
                        setDraft(p.settings);
                        notify(`Profile "${p.name}" loaded and applied.`, 'info');
                      }}
                    >
                      Load
                    </button>{' '}
                    <button
                      className="danger"
                      onClick={() => {
                        if (!window.confirm(`Delete the profile "${p.name}"? This cannot be undone.`)) return;
                        deleteProfile(p.name);
                        setProfiles(loadProfiles());
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

        </> },
        { id: 'backup', label: 'Backup & driver', content: <>
      <Section title="Backup and restore">
        <p className="hint">
          Saves the printers, settings, profiles, your own designs and the trusted sites to one file. The shared secret is
          never included: set it again after a restore.
        </p>
        <div className="row">
          <button onClick={exportBackup}>Export backup</button>
          <label className="file-button">
            Import backup
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                void importBackup(file);
              }}
            />
          </label>
        </div>
      </Section>

      <Section title="Support">
        <p className="hint">
          Copies a summary for support: browser, printer name, settings and the last errors. Passwords and shared secrets are never
          included.
        </p>
        <div className="row">
          <button onClick={() => void copyDiagnostics()}>Copy diagnostics</button>
          <button
            disabled={errors.length === 0}
            onClick={() => {
              clearErrors();
              setErrors([]);
            }}
          >
            Clear error log
          </button>
        </div>
        {errors.length === 0 ? (
          <p className="hint">No errors recorded.</p>
        ) : (
          <ul>
            {errors.map((e, i) => (
              <li key={`${i}-${e.at}`}>
                <small>{new Date(e.at).toLocaleString()}</small> {e.message}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <DriverHelp />
        </> },
        { id: 'language', label: 'Language', content: <>
      <Section title={t('settings.language')}>
        <p className="hint">{t('settings.languageHint')}</p>
        <Field label={t('settings.language')}>
          <select value={currentLanguage()} onChange={(e) => setLanguage(e.target.value)}>
            {languages().map(([code, name]) => (
              <option key={code} value={code}>{name}</option>
            ))}
          </select>
        </Field>
      </Section>

        </> },
      ]}
    />
  );
}
