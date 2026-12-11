import { useMemo, useState } from 'react';
import type { PrinterSettings, ThermalPrinter } from '../printing/printer';
import { SAMPLE_LABEL, SAMPLE_RECEIPT, LABEL_TEMPLATES, RECEIPT_TEMPLATES } from '../data/defaults';
import { drawLabel, drawReceipt } from '../render/draw';
import { renderLabelHtml } from '../render/labels';
import { renderReceiptHtml } from '../render/receipts';
import { buildPdf, canvasToJpeg } from '../printing/pdf';
import { HtmlPreview, Section, Split, SubTabs } from './shared';
import { CalibrationPanel } from './CalibrationPanel';
import { downloadBlob } from './download';
import { loadCounters, resetCounter } from '../printing/counters';
import type { Notify, OutputMode } from './types';

/** Test prints, printer tools and calibration, for the selected mode (label or receipt). */
export function TestPanel({
  printer,
  settings,
  notify,
  mode,
}: {
  printer: ThermalPrinter;
  settings: PrinterSettings;
  notify: Notify;
  mode: OutputMode;
}) {
  const receipt = useMemo(() => ({ ...RECEIPT_TEMPLATES[0]!, paperMm: settings.paperMm }), [settings.paperMm]);
  const label = LABEL_TEMPLATES[0]!;
  const receiptHtml = useMemo(() => renderReceiptHtml(receipt, SAMPLE_RECEIPT), [receipt, settings.decimalComma]);
  const labelHtml = useMemo(() => renderLabelHtml(label, SAMPLE_LABEL), [label, settings.decimalComma]);
  const [raw, setRaw] = useState<string | null>(null);
  const [counters, setCounters] = useState(loadCounters);
  const reset = (kind: 'receipt' | 'labels') => {
    resetCounter(kind);
    setCounters(loadCounters());
  };

  const run = async (text: string, action: () => Promise<void>) => {
    try {
      await action();
      setCounters(loadCounters());
      notify(`${text} sent to the printer.`, 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const readRaw = async () => {
    try {
      await printer.readStatus();
      setRaw(printer.lastRaw.map((b) => (b === null ? 'no answer' : `0x${b.toString(16).padStart(2, '0')}`)).join('  '));
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const savePdf = (canvas: HTMLCanvasElement, fileName: string, widthMm: number) => {
    const pdf = buildPdf([{ jpeg: canvasToJpeg(canvas), widthPx: canvas.width, heightPx: canvas.height, widthMm }]);
    downloadBlob(new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), `${fileName}.pdf`);
    notify(`${fileName}.pdf saved.`, 'ok');
  };

  return (
    <SubTabs
      tabs={[
        {
          id: 'prints',
          label: 'Test prints',
          content: (
            <Split
              left={
                <Section title="Test print">
                  <p className="hint">
                    {mode === 'receipt'
                      ? 'The printer must be in receipt mode. Most printers are switched by a dial or a setting on the printer itself.'
                      : 'The printer must be in label mode. Most printers are switched by a dial or a setting on the printer itself.'}
                  </p>
                  <div className="row">
                    {mode === 'receipt' && (
                      <button
                        disabled={!printer.canPrint}
                        onClick={() =>
                          void run('Test receipt', async () =>
                            printer.printReceipt(await drawReceipt(receipt, SAMPLE_RECEIPT), 'Test receipt', {
                              kind: 'receipt',
                              template: receipt,
                              data: SAMPLE_RECEIPT,
                            }),
                          )
                        }
                      >
                        Print test receipt ({receipt.paperMm} mm)
                      </button>
                    )}
                    {mode === 'label' && (
                      <button
                        disabled={!printer.canPrint}
                        onClick={() =>
                          void run('Test label', async () =>
                            printer.printLabels([await drawLabel(label, SAMPLE_LABEL)], 1, 'Test label', {
                              kind: 'label',
                              templateId: label.id,
                              data: SAMPLE_LABEL,
                              copies: 1,
                            }),
                          )
                        }
                      >
                        Print test label ({label.widthMm} × {label.heightMm} mm)
                      </button>
                    )}
                  </div>
                </Section>
              }
              right={
                <Section title="Preview">
                  {mode === 'receipt' && (
                    <>
                      <h3>Receipt</h3>
                      <HtmlPreview html={receiptHtml} zoom={1.4} />
                    </>
                  )}
                  {mode === 'label' && (
                    <>
                      <h3>Label ({label.widthMm} × {label.heightMm} mm)</h3>
                      <HtmlPreview html={labelHtml} zoom={3} />
                    </>
                  )}
                </Section>
              }
            />
          ),
        },
        {
          id: 'tools',
          label: 'Printer tools',
          content: (
            <Section title="Printer tools">
              {mode === 'receipt' && (
                <div className="row">
                  <button disabled={!printer.canPrint} onClick={() => void run('Cash drawer signal', () => printer.openCashDrawer())}>
                    Open cash drawer
                  </button>
                </div>
              )}
              <div className="row">
                <button disabled={!printer.connected} onClick={() => void readRaw()}>
                  Read raw status
                </button>
              </div>
              <div className="row">
                {mode === 'label' && (
                  <button disabled={!printer.canPrint} onClick={() => void run('Feed one label', () => printer.feedLabel())}>
                    Feed one label
                  </button>
                )}
                {mode === 'receipt' && (
                  <button disabled={!printer.canPrint} onClick={() => void run('Cut command', () => printer.cutPaper())}>
                    Cut paper now
                  </button>
                )}
              </div>
              {raw && <p className="hint">Raw status bytes (printer, offline, paper): {raw}</p>}
              <h3>Roll counter</h3>
              <p className="hint">Counts what was printed since the roll was last changed. Reset it when you load a new roll.</p>
              <div className="row">
                {mode === 'receipt' && (
                  <>
                    <span>Receipts: <b>{counters.receipts}</b></span>
                    <button onClick={() => reset('receipt')}>Reset receipt roll</button>
                  </>
                )}
                {mode === 'label' && (
                  <>
                    <span>Labels: <b>{counters.labels}</b></span>
                    <button onClick={() => reset('labels')}>Reset label roll</button>
                  </>
                )}
              </div>
              <h3>Save as PDF</h3>
              <div className="row">
                {mode === 'receipt' && (
                  <button onClick={() => void drawReceipt(receipt, SAMPLE_RECEIPT).then((c) => savePdf(c, 'test-receipt', receipt.paperMm))}>
                    Test receipt
                  </button>
                )}
                {mode === 'label' && (
                  <button onClick={() => void drawLabel(label, SAMPLE_LABEL).then((c) => savePdf(c, 'test-label', label.widthMm))}>
                    Test label
                  </button>
                )}
              </div>
            </Section>
          ),
        },
        {
          id: 'calibration',
          label: 'Calibration',
          content: <CalibrationPanel printer={printer} settings={settings} notify={notify} mode={mode} />,
        },
      ]}
    />
  );
}
