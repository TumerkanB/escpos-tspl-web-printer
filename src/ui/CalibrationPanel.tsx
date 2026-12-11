import { useMemo, useState } from 'react';
import type { PrinterSettings, ThermalPrinter } from '../printing/printer';
import { htmlToCanvas, CSS_PX_PER_MM } from '../render/html';
import { calibrationLabelHtml, calibrationReceiptHtml } from '../render/calibration';
import { DOTS_PER_MM } from '../printing/raster';
import { HtmlPreview, Section } from './shared';
import type { Notify, OutputMode } from './types';

/**
 * Prints a ruler label and a width frame, so the shift, gap and paper width can be read off the
 * paper instead of guessed. Change the values in Settings and print again.
 */
export function CalibrationPanel({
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
  const [busy, setBusy] = useState(false);
  const labelHtml = useMemo(
    () =>
      calibrationLabelHtml({
        printWidthMm: settings.headWidthMm,
        labelWidthMm: settings.labelWidthMm,
        heightMm: settings.labelHeightMm,
        offsetXMm: settings.labelOffsetXMm,
        offsetYMm: settings.labelOffsetYMm,
        gapMm: settings.labelGapMm,
      }),
    [settings],
  );
  const printableMm = settings.paperMm === 58 ? 48 : 72;
  const receiptHtml = useMemo(
    () => calibrationReceiptHtml(printableMm * CSS_PX_PER_MM, printableMm, `Roll ${settings.paperMm} mm`),
    [printableMm, settings.paperMm],
  );

  const printLabel = async () => {
    setBusy(true);
    try {
      // Drawn at the print head width, so the ruler on the paper matches the numbers on screen.
      const canvas = await htmlToCanvas(
        labelHtml,
        settings.headWidthMm * CSS_PX_PER_MM,
        settings.labelHeightMm * CSS_PX_PER_MM,
        Math.round(settings.headWidthMm * DOTS_PER_MM),
      );
      await printer.printLabels([canvas], 1, 'Calibration label');
      notify('Calibration label sent.', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const printReceipt = async () => {
    setBusy(true);
    try {
      const cssWidth = printableMm * CSS_PX_PER_MM;
      const canvas = await htmlToCanvas(receiptHtml, cssWidth, cssWidth * 0.8, printableMm * DOTS_PER_MM);
      await printer.printReceipt(canvas, 'Calibration receipt');
      notify('Calibration receipt sent.', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Calibration">
      <p className="hint">
        {mode === 'label'
          ? `The ruler spans the print head (${settings.headWidthMm} mm), which is the width that prints. The box inside it is the label on the roll (${settings.labelWidthMm} × ${settings.labelHeightMm} mm). If the print starts too far right, use a negative X shift (as many millimetres as the gap you see). Adjust in Settings and print again.`
          : `The box spans the printable width (${printableMm} mm for a ${settings.paperMm} mm roll). If the right edge is cut off on paper, switch the receipt roll width in Settings and print again.`}
      </p>
      <div className="row">
        {mode === 'label' && (
          <button disabled={!printer.canPrint || busy} onClick={() => void printLabel()}>
            Print calibration label
          </button>
        )}
        {mode === 'receipt' && (
          <button disabled={!printer.canPrint || busy} onClick={() => void printReceipt()}>
            Print calibration receipt
          </button>
        )}
      </div>
      <div className="previews">
        {mode === 'label' && (
          <div>
            <h3>Label on a {settings.headWidthMm} mm print head</h3>
            <HtmlPreview html={labelHtml} zoom={3} />
          </div>
        )}
        {mode === 'receipt' && (
          <div>
            <h3>Receipt width ({printableMm} mm)</h3>
            <HtmlPreview html={receiptHtml} zoom={1.2} />
          </div>
        )}
      </div>
    </Section>
  );
}
