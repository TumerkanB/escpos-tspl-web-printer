/**
 * Printer status for receipt printers, from the real-time status commands of ESC/POS
 * (DLE EOT n). Bit meanings follow the usual ESC/POS documentation; vendors differ slightly, so
 * check the first readings against a printed sheet on your printer.
 */

export const STATUS_COMMANDS = {
  /** DLE EOT 1: printer status (online, drawer). */
  printer: new Uint8Array([0x10, 0x04, 0x01]),
  /** DLE EOT 2: offline cause (cover open, paper end, error). */
  offline: new Uint8Array([0x10, 0x04, 0x02]),
  /** DLE EOT 4: paper roll sensor (paper near end, paper end). */
  paper: new Uint8Array([0x10, 0x04, 0x04]),
} as const;

export interface PrinterStatus {
  /** False when the printer did not answer in time. */
  readonly responding: boolean;
  readonly online: boolean;
  readonly coverOpen: boolean;
  readonly paperOut: boolean;
  readonly paperLow: boolean;
  readonly error: boolean;
  /** Raw answers, for diagnosis: printer, offline, paper. */
  readonly raw: { printer: number | null; offline: number | null; paper: number | null };
}

/** Turns the three status bytes into readable flags. A missing byte counts as "not reported". */
export function decodeStatus(printer: number | null, offline: number | null, paper: number | null): PrinterStatus {
  const responding = printer !== null || offline !== null || paper !== null;
  const p = printer ?? 0;
  const o = offline ?? 0;
  const r = paper ?? 0;
  const paperOut = (o & 0x20) !== 0 || (r & 0x60) !== 0;
  return {
    responding,
    online: responding && (p & 0x08) === 0,
    coverOpen: (o & 0x04) !== 0,
    paperOut,
    paperLow: !paperOut && (r & 0x0c) !== 0,
    error: (o & 0x40) !== 0,
    raw: { printer, offline, paper },
  };
}

/** A status with nothing reported (labels, or a printer that did not answer). */
export const NO_STATUS: PrinterStatus = decodeStatus(null, null, null);

/** Short text for the header, e.g. "Ready" or "Cover open". */
export function describeStatus(status: PrinterStatus): string {
  if (!status.responding) return 'No answer from printer';
  if (status.coverOpen) return 'Cover open';
  if (status.paperOut) return 'Out of paper';
  if (status.error) return 'Printer error';
  if (!status.online) return 'Offline';
  if (status.paperLow) return 'Paper running low';
  return 'Ready';
}
