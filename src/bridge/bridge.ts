/**
 * Embedded use: another app (for example a point-of-sale app) puts this tool in an iframe with
 * `allow="usb"` and sends it print requests with postMessage. The tool answers each request.
 *
 * Only pages whose origin the user has trusted (Settings → Embedded use) can print. Each request
 * goes to the default printer for its role (receipt or label), or to the printer named by its
 * `printer` id. Printers must already be connected in this window: connecting needs a click here.
 */
import { drawLabel, drawReceipt } from '../render/draw';
import type { LabelData, LabelTemplate } from '../render/labels';
import type { ReceiptData, ReceiptTemplate } from '../render/receipts';
import type { ThermalPrinter } from '../printing/printer';
import { CloneError } from '../printing/errors';

/** Chooses the printer for a role, or the one with this id. Null when there is none. */
export type PrinterFor = (role: 'label' | 'receipt', id?: string) => ThermalPrinter | null;

export const CHANNEL = 'thermelo';

export type BridgeRequest = (
  | { channel: typeof CHANNEL; id: string; type: 'status' }
  | { channel: typeof CHANNEL; id: string; type: 'print-receipt'; receipt: ReceiptData; templateId?: string }
  | { channel: typeof CHANNEL; id: string; type: 'print-labels'; labels: LabelData[]; templateId?: string; copies?: number }
) & {
  /** Must match the shared secret set in the tool, when one is set. */
  token?: string;
  /** Which printer to use, by the id shown on the Printers page. Optional: the default is used. */
  printer?: string;
};

export interface BridgeResult {
  readonly channel: typeof CHANNEL;
  readonly id: string;
  readonly type: 'result';
  readonly ok: boolean;
  readonly error?: string;
  /** Set when the job printed but a copy on a clone printer did not. Do not send the job again. */
  readonly warning?: string;
  readonly connected?: boolean;
  readonly deviceName?: string | null;
}

/** Largest request accepted, in characters of JSON. */
export const MAX_REQUEST_CHARS = 200_000;
/** Requests waiting at once. More are refused rather than queued. */
export const MAX_QUEUED = 20;

/** Checks a request's shape before anything is drawn or printed. Returns the first problem, or null. */
export function validateRequest(data: unknown): string | null {
  if (!data || typeof data !== 'object') return 'The request is not an object.';
  const r = data as Record<string, unknown>;
  if (typeof r.id !== 'string' || r.id.length === 0 || r.id.length > 64) return 'The request needs an id of 1 to 64 characters.';
  if (r.type === 'status') return null;
  if (r.templateId !== undefined && typeof r.templateId !== 'string') return 'templateId must be text.';
  if (r.printer !== undefined && (typeof r.printer !== 'string' || r.printer.length > 64)) return 'printer must be the id of a printer, as text.';
  if (r.type === 'print-receipt') {
    if (!r.receipt || typeof r.receipt !== 'object') return 'print-receipt needs a receipt object.';
    const receipt = r.receipt as Record<string, unknown>;
    if (typeof receipt.businessName !== 'string' || typeof receipt.total !== 'string') return 'The receipt needs businessName and total as text.';
    if (!Array.isArray(receipt.items) || !Array.isArray(receipt.payments)) return 'The receipt needs items and payments lists.';
    return null;
  }
  if (r.type === 'print-labels') {
    if (!Array.isArray(r.labels) || r.labels.length === 0) return 'print-labels needs a non-empty labels list.';
    if (r.labels.length > 500) return 'At most 500 labels per request.';
    for (const label of r.labels as Array<Record<string, unknown>>) {
      if (!label || typeof label.name !== 'string' || typeof label.code !== 'string') return 'Every label needs name and code as text.';
    }
    if (r.copies !== undefined && (typeof r.copies !== 'number' || !Number.isInteger(r.copies) || r.copies < 1 || r.copies > 100)) {
      return 'copies must be a whole number from 1 to 100.';
    }
    return null;
  }
  return `Unknown request type "${String(r.type)}".`;
}

export interface BridgeOptions {
  readonly printerFor: PrinterFor;
  /** Asks the cashier before an embedded request prints. */
  readonly confirm?: (origin: string, type: string) => boolean;
  readonly labelTemplates: () => LabelTemplate[];
  readonly receiptTemplates: () => ReceiptTemplate[];
  readonly trustedOrigins: () => string[];
  /** Shared secret: when set, every request must send it. Null or empty = no secret. */
  readonly token: () => string | null;
  /** Called after each request, for the page to show what happened. */
  readonly onActivity?: (text: string) => void;
}

/** Starts answering print requests. Returns a function that stops it. */
export function startBridge(options: BridgeOptions): () => void {
  let queue: Promise<void> = Promise.resolve();
  let pending = 0;

  const reply = (target: MessageEventSource | null, origin: string, result: BridgeResult) => {
    if (target && 'postMessage' in target) (target as Window).postMessage(result, origin);
  };

  const handle = async (request: BridgeRequest): Promise<Omit<BridgeResult, 'channel' | 'id' | 'type' | 'ok'> & { ok: boolean }> => {
    if (request.type === 'status') {
      const any = options.printerFor('receipt') ?? options.printerFor('label');
      return { ok: true, connected: any?.connected ?? false, deviceName: any?.deviceName ?? null };
    }
    const role = request.type === 'print-receipt' ? 'receipt' : 'label';
    const printer = options.printerFor(role, request.printer);
    if (!printer) {
      return { ok: false, error: request.printer ? `No printer with id "${request.printer}" is set up in the tool.` : `No ${role} printer is set up in the tool. Add one on the Printers page.` };
    }
    // No automatic reconnect here: with several printers, "the first one the browser remembers" could be the wrong one.
    if (!printer.connected && !printer.settings.dryRun) {
      return { ok: false, error: `The ${role} printer is not connected in this window. Open the tool and connect it on the Printers page.` };
    }
    // A failed clone is only a warning: answering "not ok" would make the host print the job twice.
    const send = async (job: Promise<void>): Promise<{ ok: boolean; warning?: string }> => {
      try {
        await job;
        return { ok: true };
      } catch (err) {
        if (err instanceof CloneError) return { ok: true, warning: err.message };
        throw err;
      }
    };
    if (request.type === 'print-receipt') {
      const template = pick(options.receiptTemplates(), request.templateId);
      if (!template) return { ok: false, error: `Receipt design "${request.templateId}" was not found.` };
      return send(printer.printReceipt(await drawReceipt(template, request.receipt)));
    }
    const template = pick(options.labelTemplates(), request.templateId);
    if (!template) return { ok: false, error: `Label design "${request.templateId}" was not found.` };
    const copies = Math.max(1, Math.floor(request.copies ?? 1));
    const canvases: HTMLCanvasElement[] = [];
    for (const label of request.labels) canvases.push(await drawLabel(template, label));
    // The printer repeats each label itself, so copies do not multiply the data sent.
    return send(printer.printLabels(canvases, copies));
  };

  const onMessage = (event: MessageEvent) => {
    if (typeof event.data === 'object' && event.data && (event.data as { channel?: unknown }).channel !== CHANNEL) return;
    let raw = event.data;
    try {
      if (JSON.stringify(raw ?? null).length > MAX_REQUEST_CHARS) {
        reply(event.source, event.origin, { channel: CHANNEL, id: String((raw as { id?: unknown })?.id ?? ''), type: 'result', ok: false, error: 'The request is too large.' });
        return;
      }
    } catch {
      return;
    }
    const data = raw as Partial<BridgeRequest> | null;
    if (!data || data.channel !== CHANNEL || typeof data.id !== 'string') return;
    const problem = validateRequest(data);
    if (problem) {
      reply(event.source, event.origin, { channel: CHANNEL, id: data.id, type: 'result', ok: false, error: problem });
      return;
    }
    if (pending >= MAX_QUEUED) {
      reply(event.source, event.origin, { channel: CHANNEL, id: data.id, type: 'result', ok: false, error: 'Too many requests are waiting. Try again shortly.' });
      return;
    }
    const allowed = options.trustedOrigins();
    if (!allowed.includes(event.origin)) {
      reply(event.source, event.origin, { channel: CHANNEL, id: data.id, type: 'result', ok: false, error: `Origin ${event.origin} is not trusted in this tool.` });
      options.onActivity?.(`Refused a request from ${event.origin}`);
      return;
    }
    const expected = options.token();
    if (expected && data.token !== expected) {
      reply(event.source, event.origin, { channel: CHANNEL, id: data.id, type: 'result', ok: false, error: 'The shared secret does not match.' });
      options.onActivity?.(`Refused a request from ${event.origin}: wrong secret`);
      return;
    }
    const request = data as BridgeRequest;
    if (request.type !== 'status' && options.confirm && !options.confirm(event.origin, request.type)) {
      reply(event.source, event.origin, { channel: CHANNEL, id: request.id, type: 'result', ok: false, error: 'The cashier did not confirm the print.' });
      options.onActivity?.(`${request.type} from ${event.origin}: declined at the till`);
      return;
    }
    pending++;
    queue = queue.then(async () => {
      let result: BridgeResult;
      try {
        const outcome = await handle(request);
        result = { channel: CHANNEL, id: request.id, type: 'result', ...outcome };
        options.onActivity?.(`${request.type} from ${event.origin}: ${outcome.ok ? 'done' : outcome.error}`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        result = { channel: CHANNEL, id: request.id, type: 'result', ok: false, error: message };
        options.onActivity?.(`${request.type} from ${event.origin} failed: ${message}`);
      }
      reply(event.source, event.origin, result);
    }).finally(() => {
      pending--;
    });
  };

  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}

function pick<T extends { id: string }>(list: readonly T[], id: string | undefined): T | undefined {
  return id ? list.find((t) => t.id === id) : list[0];
}
