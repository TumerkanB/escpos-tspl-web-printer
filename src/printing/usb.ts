/**
 * WebUSB access to a printer. Chrome and Edge only, on https or localhost. The printer must have a
 * driver that lets the browser open it (WinUSB on Windows, installed once with Zadig).
 */

/* WebUSB typings (the DOM library does not ship them). */
export interface UsbEndpoint {
  readonly endpointNumber: number;
  readonly direction: 'in' | 'out';
  readonly type: 'bulk' | 'interrupt' | 'isochronous';
}
export interface UsbAlternate {
  readonly interfaceClass: number;
  readonly endpoints: readonly UsbEndpoint[];
}
export interface UsbInterface {
  readonly interfaceNumber: number;
  readonly claimed: boolean;
  readonly alternates: readonly UsbAlternate[];
}
export interface UsbConfiguration {
  readonly interfaces: readonly UsbInterface[];
}
export interface UsbTransferResult {
  readonly status: string;
  readonly data?: DataView;
}
export interface UsbDevice {
  readonly vendorId: number;
  readonly productId: number;
  readonly productName?: string;
  readonly serialNumber?: string;
  readonly opened: boolean;
  readonly configuration: UsbConfiguration | null;
  open(): Promise<void>;
  selectConfiguration(value: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  transferOut(endpointNumber: number, data: Uint8Array<ArrayBuffer>): Promise<{ status: string }>;
  transferIn(endpointNumber: number, length: number): Promise<UsbTransferResult>;
}
interface UsbApi {
  requestDevice(options: { filters: Array<{ vendorId?: number; classCode?: number }> }): Promise<UsbDevice>;
  getDevices(): Promise<UsbDevice[]>;
}

/** USB class code of printers. */
const PRINTER_CLASS = 0x07;
/** Bytes per transfer: small enough for the printer's buffer. */
const CHUNK_BYTES = 4096;

function usbApi(): UsbApi | null {
  return (navigator as Navigator & { usb?: UsbApi }).usb ?? null;
}

/** False in browsers without WebUSB (Firefox, Safari) and on pages that are not https or localhost. */
export function isWebUsbSupported(): boolean {
  return usbApi() !== null && window.isSecureContext;
}

/** Asks the user to choose a printer (needs a click). The browser remembers the choice for this site. */
export async function requestPrinter(): Promise<UsbDevice> {
  const usb = usbApi();
  if (!usb || !window.isSecureContext) {
    throw new Error('This browser cannot print over USB. Use Chrome or Edge on https or localhost.');
  }
  return usb.requestDevice({ filters: [{ classCode: PRINTER_CLASS }] });
}

/** Every printer this site was given before (for more than one printer). */
export async function printerDevices(): Promise<UsbDevice[]> {
  const usb = usbApi();
  if (!usb || !window.isSecureContext) return [];
  return (await usb.getDevices()).filter(looksLikePrinter);
}

/** The printer this site was given before, or null. */
export async function pairedPrinter(): Promise<UsbDevice | null> {
  const usb = usbApi();
  if (!usb || !window.isSecureContext) return null;
  const devices = await usb.getDevices();
  return devices.find(looksLikePrinter) ?? null;
}

function looksLikePrinter(device: UsbDevice): boolean {
  return (device.configuration?.interfaces ?? []).some((i) =>
    i.alternates.some((a) => a.interfaceClass === PRINTER_CLASS),
  );
}

export interface PrinterEndpoints {
  readonly out: number;
  /** Where the printer sends status answers. Absent when the printer has no IN endpoint. */
  readonly in?: number;
}

/** Opens the printer and finds its bulk OUT (and IN) endpoints. */
export async function openPrinter(device: UsbDevice): Promise<PrinterEndpoints> {
  try {
    if (!device.opened) await device.open();
    if (device.configuration === null) await device.selectConfiguration(1);
  } catch (err) {
    throw new Error(
      `The printer could not be opened (${err instanceof Error ? err.message : String(err)}). ` +
        'On Windows give it the WinUSB driver with Zadig, and close other programs that use it.',
      { cause: err },
    );
  }
  const interfaces = [...(device.configuration?.interfaces ?? [])].sort((a, b) => {
    const isPrinter = (i: UsbInterface) => (i.alternates.some((x) => x.interfaceClass === PRINTER_CLASS) ? 0 : 1);
    return isPrinter(a) - isPrinter(b);
  });
  for (const iface of interfaces) {
    const endpoints = iface.alternates.flatMap((a) => a.endpoints);
    const out = endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
    if (!out) continue;
    const input = endpoints.find((e) => e.direction === 'in' && e.type === 'bulk');
    if (!iface.claimed) await device.claimInterface(iface.interfaceNumber);
    return { out: out.endpointNumber, in: input?.endpointNumber };
  }
  throw new Error('The printer has no USB output this page can write to.');
}

/** Attempts per chunk before a transfer is reported as failed. */
const CHUNK_ATTEMPTS = 3;

/**
 * Sends raw printer bytes, in chunks. A chunk that fails is retried a few times with a short pause,
 * since brief USB hiccups are common; a printer that stays unreachable still fails.
 */
export async function writeChunks(device: UsbDevice, endpoint: number, data: Uint8Array): Promise<void> {
  for (let offset = 0; offset < data.length; offset += CHUNK_BYTES) {
    const chunk = data.slice(offset, offset + CHUNK_BYTES) as Uint8Array<ArrayBuffer>;
    let lastStatus = 'unknown';
    let sent = false;
    for (let attempt = 1; attempt <= CHUNK_ATTEMPTS && !sent; attempt++) {
      const result = await device.transferOut(endpoint, chunk);
      lastStatus = result.status;
      sent = result.status === 'ok';
      if (!sent && attempt < CHUNK_ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, 120 * attempt));
    }
    if (!sent) throw new Error(`USB transfer failed (${lastStatus}) after ${CHUNK_ATTEMPTS} attempts.`);
  }
}

/** Calls `onGone` when the printer is unplugged (WebUSB disconnect event). Returns the stop function. */
export function watchDisconnect(device: UsbDevice, onGone: () => void): () => void {
  const usb = (navigator as Navigator & { usb?: { addEventListener?: (t: string, l: (e: { device: UsbDevice }) => void) => void; removeEventListener?: (t: string, l: (e: { device: UsbDevice }) => void) => void } }).usb;
  if (!usb?.addEventListener) return () => undefined;
  const listener = (event: { device: UsbDevice }) => {
    if (event.device === device) onGone();
  };
  usb.addEventListener('disconnect', listener);
  return () => usb.removeEventListener?.('disconnect', listener);
}

/** Reads up to `length` bytes from the printer, or returns what arrived before the timeout. */
export async function readBytes(device: UsbDevice, endpoint: number, length: number, timeoutMs = 800): Promise<Uint8Array> {
  const read = device.transferIn(endpoint, length).then((result) =>
    result.status === 'ok' && result.data ? new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength) : new Uint8Array(0),
  );
  const timeout = new Promise<Uint8Array>((resolve) => setTimeout(() => resolve(new Uint8Array(0)), timeoutMs));
  return Promise.race([read, timeout]);
}
