import { CloneError } from './errors';
import { bumpCounter } from './counters';
import { addHistory } from '../data/history';
import { escPosRasterJob } from './escpos';
import { DOTS_PER_MM, fitToHead, canvasToMono, type MonoImage } from './raster';
import { STATUS_COMMANDS, NO_STATUS, decodeStatus, type PrinterStatus } from './status';
import { tsplLabelJob } from './tspl';
import {
  openPrinter,
  pairedPrinter,
  readBytes,
  requestPrinter,
  watchDisconnect,
  writeChunks,
  type PrinterEndpoints,
  type UsbDevice,
} from './usb';

/** Settings version. Older saved settings are upgraded by loadSettings. */
export const SETTINGS_VERSION = 2;

/** Paper, label and behaviour settings. Saved on this computer. */
export interface PrinterSettings {
  readonly version: number;
  /** Receipt roll width: 58 mm rolls print 48 mm, 80 mm rolls 72 mm. */
  readonly paperMm: 58 | 80;
  /** Width of the print head in mm (48 on a PT260). Labels wider than the head are fitted to it. */
  readonly headWidthMm: number;
  /** Label size on the roll, in mm. */
  readonly labelWidthMm: number;
  readonly labelHeightMm: number;
  /** Gap between labels, in mm. */
  readonly labelGapMm: number;
  /** Shifts labels right (+) or left (-), and down (+) or up (-), in mm. */
  readonly labelOffsetXMm: number;
  readonly labelOffsetYMm: number;
  readonly labelRotate180: boolean;
  /** Print darkness (TSPL DENSITY, 0-15) and speed (TSPL SPEED, 1-6). */
  readonly density: number;
  readonly speed: number;
  /** Blank lines fed after a receipt, and whether to cut the paper. */
  readonly feedLines: number;
  readonly cutAfterReceipt: boolean;
  /** Dithering for images on thermal paper (keeps photo detail, looks grainy). */
  readonly ditherImages: boolean;
  /** Decimal comma (1234,50) instead of decimal point (1234.50) for printed numbers. */
  readonly decimalComma: boolean;
  /** Labels go to the receipt printer too (one printer). Off = a separate label printer. */
  readonly sharedPrinter: boolean;
  /** Dry run: build every job and record it in history, but send nothing to the printer. */
  readonly dryRun: boolean;
  /** Embedded requests wait for the cashier to confirm each one. */
  readonly confirmEmbedded: boolean;
}

export const DEFAULT_SETTINGS: PrinterSettings = {
  version: SETTINGS_VERSION,
  paperMm: 58,
  headWidthMm: 48,
  labelWidthMm: 55,
  labelHeightMm: 25,
  labelGapMm: 2,
  labelOffsetXMm: 0,
  labelOffsetYMm: 0,
  labelRotate180: false,
  density: 8,
  speed: 4,
  feedLines: 4,
  cutAfterReceipt: true,
  ditherImages: true,
  decimalComma: false,
  sharedPrinter: true,
  dryRun: false,
  confirmEmbedded: false,
};

const SETTINGS_KEY = 'thermelo.settings';

/** Reads saved settings, filling in defaults for anything missing (older versions included). */
export function loadSettings(): PrinterSettings {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const saved: unknown = JSON.parse(raw);
    // Version 1 had no version field; its values carry over unchanged.
    return sanitizeSettings(saved);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Settings from storage or an imported file, keeping only values of the right type. */
export function sanitizeSettings(raw: unknown): PrinterSettings {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
    const value = source[key];
    if (typeof value === typeof fallback && (typeof value !== 'number' || Number.isFinite(value))) out[key] = value;
  }
  out.paperMm = out.paperMm === 80 ? 80 : 58;
  out.version = SETTINGS_VERSION;
  return out as unknown as PrinterSettings;
}

/** Keeps a typed value inside what the printer accepts. */
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** One transfer sequence at a time per USB device, even when two saved printers are the same device. */
const deviceQueues = new WeakMap<UsbDevice, Promise<unknown>>();
function onDevice<T>(device: UsbDevice, task: () => Promise<T>): Promise<T> {
  const next = (deviceQueues.get(device) ?? Promise.resolve()).then(task, task);
  deviceQueues.set(device, next.catch(() => undefined));
  return next;
}

export function saveSettings(settings: PrinterSettings): void {
  if (typeof localStorage !== 'undefined') localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, version: SETTINGS_VERSION }));
}

/** Printable width of each roll, in dots. */
export function receiptWidthDots(paperMm: 58 | 80): number {
  return (paperMm === 58 ? 48 : 72) * DOTS_PER_MM;
}

/** The ESC/POS command that opens the cash drawer on pin 2 (50 ms on, 500 ms off). */
export const CASH_DRAWER_COMMAND = new Uint8Array([0x1b, 0x70, 0x00, 0x19, 0xfa]);

/**
 * A thermal printer connected over USB. Receipts are sent as ESC/POS and labels as TSPL; the
 * printer itself must be in the matching mode. All USB traffic goes through one queue, so a
 * status read never runs at the same time as a print.
 */
/** A printer that receives copies of a job, with its name for messages. */
export interface MirrorTarget {
  readonly name: string;
  readonly printer: ThermalPrinter;
}

export class ThermalPrinter {
  private device: UsbDevice | null = null;
  private endpoints: PrinterEndpoints | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private settingsValue: PrinterSettings;
  private lastStatusValue: PrinterStatus = NO_STATUS;
  private lastRawValue: Array<number | null> = [];
  private stopWatching: (() => void) | null = null;
  /** Called when the printer is unplugged (or the browser loses it). */
  onDisconnect: (() => void) | null = null;

  constructor(settings: PrinterSettings = loadSettings()) {
    this.settingsValue = settings;
  }

  get settings(): PrinterSettings {
    return this.settingsValue;
  }

  set settings(value: PrinterSettings) {
    this.applySettings(value);
    if (this.onSettingsChange) this.onSettingsChange(value);
    else saveSettings(value);
  }

  /** Sets the value without saving it anywhere (used by the hub, which saves it itself). */
  applySettings(value: PrinterSettings): void {
    this.settingsValue = value;
  }

  /** Called when the settings change, so the owner (the printer hub) can save them. */
  onSettingsChange: ((value: PrinterSettings) => void) | null = null;

  /** The USB device in use, so the hub can tell when two saved printers are the same one. */
  get usbDevice(): UsbDevice | null {
    return this.device;
  }

  get connected(): boolean {
    return this.device !== null;
  }

  /** True when a USB printer is connected or dry run is enabled. */
  get canPrint(): boolean {
    return this.connected || this.settingsValue.dryRun;
  }

  get deviceName(): string | null {
    return this.device ? this.device.productName ?? 'USB printer' : null;
  }

  /** The last status read from the printer (NO_STATUS until one is read). */
  /** The three raw status bytes of the last read (printer, offline, paper); null where no answer came. */
  get lastRaw(): ReadonlyArray<number | null> {
    return this.lastRawValue;
  }

  get lastStatus(): PrinterStatus {
    return this.lastStatusValue;
  }

  /** Asks the user to choose the printer (needs a click on the page). */
  async connect(): Promise<void> {
    this.attachDevice(await requestPrinter());
  }

  /** Uses a printer this site was already given, without asking. Returns false if none. */
  async reconnect(): Promise<boolean> {
    const device = await pairedPrinter();
    if (device) this.attachDevice(device);
    return device !== null;
  }

  /** Uses this device. Used by connect() and reconnect(), and by tests with a simulated printer. */
  attachDevice(device: UsbDevice): void {
    this.stopWatching?.();
    this.device = device;
    this.endpoints = null;
    this.stopWatching = watchDisconnect(device, () => {
      this.disconnect();
      this.onDisconnect?.();
    });
  }

  disconnect(): void {
    this.stopWatching?.();
    this.stopWatching = null;
    this.device = null;
    this.endpoints = null;
    this.lastStatusValue = NO_STATUS;
  }

  /** Receipt: `canvas` is drawn at the roll's printable width and sent as ESC/POS. */
  async printReceipt(canvas: HTMLCanvasElement, title = 'Receipt', payload?: unknown): Promise<void> {
    await this.sendReceipt(canvas, title, payload);
    await this.toClones((clone) => clone.sendReceipt(canvas, title, payload));
  }

  /** Printers this one is cloned to: the same job goes to each of them at the same time. */
  mirrorsOf: () => MirrorTarget[] = () => [];

  /** Sends to every clone. Each clone draws to its own paper or label size. Failures are reported together. */
  private async toClones(send: (printer: ThermalPrinter) => Promise<void>): Promise<void> {
    const failures: string[] = [];
    await Promise.all(
      this.mirrorsOf().map(async (target) => {
        try {
          await send(target.printer);
        } catch (err) {
          failures.push(`${target.name}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }),
    );
    if (failures.length > 0) throw new CloneError(`Printed here, but a copy did not print. ${failures.join('; ')}`);
  }

  private async sendReceipt(canvas: HTMLCanvasElement, title: string, payload?: unknown): Promise<void> {
    const image = canvasToMono(fitToHead(canvas, receiptWidthDots(this.settings.paperMm)), 190, this.settings.ditherImages);
    const { feedLines, cutAfterReceipt } = this.settings;
    const job = escPosRasterJob(image, { feedLines: clamp(Math.round(feedLines), 0, 12), cut: cutAfterReceipt });
    await this.run(job, { kind: 'receipt', title, copies: 1, payload });
  }

  /** Labels: each canvas is one label at its full height, fitted to the head, sent as TSPL. */
  async printLabels(canvases: readonly HTMLCanvasElement[], copies = 1, title = 'Labels', payload?: unknown): Promise<void> {
    await this.sendLabels(canvases, copies, title, payload);
    await this.toClones((clone) => clone.sendLabels(canvases, copies, title, payload));
  }

  private async sendLabels(canvases: readonly HTMLCanvasElement[], copies: number, title: string, payload?: unknown): Promise<void> {
    const s = this.settings;
    const headDots = Math.round(clamp(s.headWidthMm, 8, 120) * DOTS_PER_MM);
    const labelHeightMm = clamp(s.labelHeightMm, 5, 300);
    const images: MonoImage[] = canvases.map((c) =>
      canvasToMono(
        fitToHead(c, headDots, {
          offsetXDots: s.labelOffsetXMm * DOTS_PER_MM,
          offsetYDots: s.labelOffsetYMm * DOTS_PER_MM,
          heightDots: Math.round(labelHeightMm * DOTS_PER_MM),
        }),
        190,
        s.ditherImages,
      ),
    );
    const job = tsplLabelJob(images, {
      widthMm: clamp(s.labelWidthMm, 8, 120),
      heightMm: labelHeightMm,
      gapMm: clamp(s.labelGapMm, 0, 20),
      rotate180: s.labelRotate180,
      copies,
      density: clamp(Math.round(s.density), 0, 15),
      speed: clamp(Math.round(s.speed), 1, 6),
    });
    await this.run(job, { kind: 'labels', title, copies: canvases.length * copies, payload });
  }

  /** Feeds one label without printing it, to load or check the roll (TSPL FORMFEED). */
  async feedLabel(): Promise<void> {
    await this.run(new TextEncoder().encode('FORMFEED\r\n'), { kind: 'labels', title: 'Feed one label', copies: 0 });
  }

  /** Full cut of the receipt paper, for printers with a cutter (ESC/POS GS V 0). */
  async cutPaper(): Promise<void> {
    await this.run(new Uint8Array([0x1d, 0x56, 0x00]), { kind: 'receipt', title: 'Cut paper', copies: 0 });
  }

  /** Opens the cash drawer connected to the receipt printer. */
  async openCashDrawer(): Promise<void> {
    await this.run(CASH_DRAWER_COMMAND, { kind: 'receipt', title: 'Cash drawer opened', copies: 0 });
  }

  /** Raw bytes, for commands the library does not build itself. */
  async send(bytes: Uint8Array): Promise<void> {
    await this.run(bytes, { kind: 'labels', title: 'Raw data', copies: 0 });
  }

  /**
   * Reads the printer's status (ESC/POS only; labels do not report it). Updates `lastStatus`.
   * Returns NO_STATUS-like values when the printer does not answer.
   */
  async readStatus(): Promise<PrinterStatus> {
    return this.enqueue(async () => {
      const device = this.requireDevice();
      return onDevice(device, async () => {
        const endpoints = await this.open(device);
        if (endpoints.in === undefined) {
          this.lastStatusValue = decodeStatus(null, null, null);
          return this.lastStatusValue;
        }
        const answers: Array<number | null> = [];
        for (const command of [STATUS_COMMANDS.printer, STATUS_COMMANDS.offline, STATUS_COMMANDS.paper]) {
          await writeChunks(device, endpoints.out, command);
          const bytes = await readBytes(device, endpoints.in, 1);
          answers.push(bytes.length > 0 ? bytes[0]! : null);
        }
        this.lastRawValue = answers;
        this.lastStatusValue = decodeStatus(answers[0]!, answers[1]!, answers[2]!);
        return this.lastStatusValue;
      });
    });
  }

  private requireDevice(): UsbDevice {
    if (!this.device) throw new Error('No printer is connected. Connect the printer first.');
    return this.device;
  }

  private async open(device: UsbDevice): Promise<PrinterEndpoints> {
    if (!this.endpoints) this.endpoints = await openPrinter(device);
    return this.endpoints;
  }

  private pending = 0;

  /** True while a job is waiting for or using the printer. */
  get busy(): boolean {
    return this.pending > 0;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    this.pending++;
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next.finally(() => {
      this.pending--;
    });
  }

  private async run(
    bytes: Uint8Array,
    info: { kind: 'receipt' | 'labels'; title: string; copies: number; payload?: unknown },
  ): Promise<void> {
    await this.enqueue(async () => {
      if (this.settings.dryRun) {
        addHistory({ ...info, title: `${info.title} (dry run)`, ok: true });
        return;
      }
      const device = this.requireDevice();
      try {
        await onDevice(device, async () => {
          const endpoints = await this.open(device);
          await writeChunks(device, endpoints.out, bytes);
        });
        // Cash drawer and raw commands have no copies and are not counted.
        if (info.copies > 0 && (info.kind === 'receipt' || info.kind === 'labels')) bumpCounter(info.kind === 'receipt' ? 'receipt' : 'labels', info.copies);
        addHistory({ ...info, ok: true });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        addHistory({ ...info, ok: false, error: message });
        throw err;
      }
    });
  }
}
