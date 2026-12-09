import { DEFAULT_SETTINGS, loadSettings, sanitizeSettings, ThermalPrinter, type MirrorTarget, type PrinterSettings } from './printer';
import { printerDevices, requestPrinter, type UsbDevice } from './usb';

/** What a printer is used for. "both" is one printer for receipts and labels. */
export type PrinterRole = 'label' | 'receipt' | 'both';

/** How a paired USB device is recognised again after a reload. */
export interface PrinterIdentity {
  readonly vendorId: number;
  readonly productId: number;
  readonly serialNumber?: string;
  /** Set when this entry is the same physical device as another entry. */
  readonly sharedWith?: string;
}

/** One saved printer: its name, role, paired device and its own settings (paper or label size). */
export interface PrinterEntry {
  readonly id: string;
  readonly name: string;
  readonly role: PrinterRole;
  /** The printer to use for its role when there is more than one. */
  readonly isDefault: boolean;
  readonly identity?: PrinterIdentity;
  /** Printers that get a copy of every job this one prints (for example a kitchen copy of a receipt). */
  readonly mirrorIds?: readonly string[];
  readonly settings: PrinterSettings;
}

export interface PrinterStore {
  load(): PrinterEntry[] | null;
  save(entries: readonly PrinterEntry[]): void;
}

export type HubEvent = { readonly type: 'change' } | { readonly type: 'disconnect'; readonly name: string };

const KEY = 'thermelo.printers';

/** Saves the printer list on this computer. */
export const localPrinterStore: PrinterStore = {
  load() {
    try {
      const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
      return raw ? normalizeEntries(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  },
  save(entries) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(entries));
    } catch {
      // Storage unavailable: the list lasts for this page only.
    }
  },
};

let sequence = 0;
function newId(): string {
  sequence++;
  return `p${Date.now().toString(36)}${sequence.toString(36)}`;
}

/** Two roles overlap when they are the same, or either one is "both". */
function overlaps(a: PrinterRole, b: PrinterRole): boolean {
  return a === b || a === 'both' || b === 'both';
}

/**
 * The saved printers and one live connection per printer. Anything that needs a printer asks the
 * hub for the one for a role (label or receipt), so no one picks a printer on every print.
 */
export class PrinterHub {
  private entries: PrinterEntry[];
  private readonly printers = new Map<string, ThermalPrinter>();
  private readonly listeners = new Set<(event: HubEvent) => void>();

  constructor(private readonly store: PrinterStore = localPrinterStore) {
    const saved = store.load();
    // First run after the multi-printer update: the existing single printer becomes "Printer 1".
    // An empty saved list is respected: the user removed every printer.
    this.entries = saved ? normalizeEntries(saved) : [makeEntry('Printer 1', 'both', true, loadSettings())];
    for (const entry of this.entries) this.attach(entry);
    this.persist();
  }

  list(): PrinterEntry[] {
    return [...this.entries];
  }

  get(id: string): PrinterEntry | undefined {
    return this.entries.find((e) => e.id === id);
  }

  printer(id: string): ThermalPrinter | undefined {
    return this.printers.get(id);
  }

  /** The printer to use for a role: the default one if there is one, otherwise the first that fits. */
  forRole(role: 'label' | 'receipt'): ThermalPrinter | null {
    const id = this.idFor(role);
    return id ? (this.printers.get(id) ?? null) : null;
  }

  /** The id of the printer used for a role, or null when none is set up for it. */
  idFor(role: 'label' | 'receipt'): string | null {
    const score = (e: PrinterEntry) => (e.role === role ? 2 : 1) + (e.isDefault ? 4 : 0);
    const best = this.entries
      .filter((e) => overlaps(e.role, role))
      .sort((a, b) => score(b) - score(a))[0];
    return best?.id ?? null;
  }

  /** Adds a printer that is not connected yet. It becomes the default if its role has none. */
  add(name: string, role: PrinterRole): string {
    const isDefault = !this.entries.some((e) => overlaps(e.role, role) && e.isDefault);
    const entry = makeEntry(name.trim() || 'Printer', role, isDefault, DEFAULT_SETTINGS);
    this.entries = [...this.entries, entry];
    this.attach(entry);
    this.changed();
    return entry.id;
  }

  /** Renames, changes the role, or makes this printer the default for its role. */
  update(id: string, patch: { name?: string; role?: PrinterRole; isDefault?: boolean }): void {
    const current = this.get(id);
    if (!current) return;
    const role = patch.role ?? current.role;
    const makeDefault = patch.isDefault ?? current.isDefault;
    this.entries = this.entries.map((e) => {
      if (e.id === id) return { ...e, name: patch.name?.trim() || e.name, role, isDefault: makeDefault };
      // Only one default per role: the others that overlap lose the flag.
      if (makeDefault && overlaps(e.role, role)) return { ...e, isDefault: false };
      return e;
    });
    this.changed();
  }

  /** Saves new settings for one printer. */
  setSettings(id: string, settings: PrinterSettings): void {
    this.printer(id)?.applySettings(settings);
    this.commit(id, { settings });
  }

  /** Sets the printers that get a copy of every job this one prints. */
  setClones(id: string, cloneIds: string[]): void {
    this.commit(id, { mirrorIds: cloneIds.filter((c) => c !== id) });
  }

  remove(id: string): void {
    this.printers.get(id)?.disconnect();
    this.printers.delete(id);
    this.entries = this.entries
      .filter((e) => e.id !== id)
      .map((e) => (e.mirrorIds?.includes(id) ? { ...e, mirrorIds: e.mirrorIds.filter((m) => m !== id) } : e));
    this.changed();
  }

  /** Asks the user which USB printer this entry is, and remembers it. */
  async connect(id: string): Promise<void> {
    const printer = this.printers.get(id);
    if (!printer) return;
    const device = await requestPrinter();
    printer.attachDevice(device);
    const twin = this.entries.find((e) => e.id !== id && this.printers.get(e.id)?.usbDevice === device);
    this.commit(id, { identity: { ...identityOf(device), ...(twin ? { sharedWith: twin.id } : {}) } });
  }

  disconnect(id: string): void {
    this.printers.get(id)?.disconnect();
    this.changed();
  }

  /**
   * Reconnects the saved printers that the browser still gives access to. Printers already
   * connected are left alone, so a print in progress is not disturbed. Returns the ids reconnected.
   */
  async reconnectAll(): Promise<string[]> {
    const devices = await printerDevices();
    const used = new Set<UsbDevice>();
    for (const printer of this.printers.values()) if (printer.usbDevice) used.add(printer.usbDevice);
    const found: string[] = [];
    const attach = (id: string, device: UsbDevice) => {
      used.add(device);
      this.printers.get(id)?.attachDevice(device);
      found.push(id);
    };
    const waiting = this.entries.filter((e) => e.identity && !this.printers.get(e.id)?.connected);
    // Entries with their own device first, then those that share another entry's device.
    for (const entry of [...waiting].sort((a, b) => Number(!!a.identity!.sharedWith) - Number(!!b.identity!.sharedWith))) {
      const identity = entry.identity!;
      const shared = identity.sharedWith ? this.printers.get(identity.sharedWith)?.usbDevice : null;
      const device =
        shared ??
        devices.find(
          (d) =>
            !used.has(d) &&
            d.vendorId === identity.vendorId &&
            d.productId === identity.productId &&
            (identity.serialNumber === undefined || d.serialNumber === identity.serialNumber),
        );
      if (device) attach(entry.id, device);
    }
    if (found.length > 0) this.changed();
    return found;
  }

  /** Listens for changes and disconnects. Returns the function that stops listening. */
  subscribe(listener: (event: HubEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private attach(entry: PrinterEntry): void {
    const printer = new ThermalPrinter(entry.settings);
    printer.onSettingsChange = (settings) => this.commit(entry.id, { settings });
    printer.mirrorsOf = () =>
      (this.get(entry.id)?.mirrorIds ?? []).flatMap((cloneId): MirrorTarget[] => {
        const clone = this.printers.get(cloneId);
        return clone ? [{ name: this.get(cloneId)?.name ?? 'Printer', printer: clone }] : [];
      });
    printer.onDisconnect = () => {
      this.emit({ type: 'disconnect', name: this.get(entry.id)?.name ?? 'Printer' });
      this.changed();
    };
    this.printers.set(entry.id, printer);
  }

  private commit(id: string, patch: Partial<Pick<PrinterEntry, 'settings' | 'identity' | 'mirrorIds'>>): void {
    this.entries = this.entries.map((e) => (e.id === id ? { ...e, ...patch } : e));
    this.changed();
  }

  private changed(): void {
    this.persist();
    this.emit({ type: 'change' });
  }

  private persist(): void {
    this.store.save(this.entries);
  }

  private emit(event: HubEvent): void {
    this.listeners.forEach((l) => l(event));
  }
}

/** The printer list from storage or a backup file, with anything malformed dropped or defaulted. */
export function normalizeEntries(raw: unknown): PrinterEntry[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Array<Partial<PrinterEntry>>)
    .filter((e) => e && typeof e.id === 'string' && typeof e.name === 'string')
    .map((e) => ({
      id: e.id!,
      name: e.name!,
      role: e.role === 'label' || e.role === 'receipt' ? e.role : 'both',
      isDefault: e.isDefault === true,
      identity: e.identity && typeof e.identity.vendorId === 'number' ? e.identity : undefined,
      mirrorIds: Array.isArray(e.mirrorIds) ? e.mirrorIds.filter((m) => typeof m === 'string') : undefined,
      settings: sanitizeSettings(e.settings),
    }));
}

function makeEntry(name: string, role: PrinterRole, isDefault: boolean, settings: PrinterSettings): PrinterEntry {
  return { id: newId(), name, role, isDefault, settings: { ...settings } };
}

function identityOf(device: UsbDevice): PrinterIdentity {
  return device.serialNumber
    ? { vendorId: device.vendorId, productId: device.productId, serialNumber: device.serialNumber }
    : { vendorId: device.vendorId, productId: device.productId };
}
