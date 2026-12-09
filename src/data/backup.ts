import { sanitizeSettings, type PrinterSettings } from '../printing/printer';
import { localPrinterStore, normalizeEntries, type PrinterEntry } from '../printing/hub';
import { loadProfiles, saveProfile, type Profile } from './profiles';
import type { LabelTemplate } from '../render/labels';
import type { ReceiptTemplate } from '../render/receipts';
import { LABEL_TEMPLATES, RECEIPT_TEMPLATES } from './defaults';
import { loadLabelTemplates, loadReceiptTemplates, loadTrustedOrigins, saveTrustedOrigins, saveLabelTemplate, saveReceiptTemplate } from './store';

export const BACKUP_VERSION = 1;

/** Everything the tool keeps on this computer, in one file. Built-in designs are not included. */
export interface Backup {
  readonly version: number;
  readonly exportedAt: string;
  readonly settings: PrinterSettings | null;
  readonly labelTemplates: LabelTemplate[];
  readonly receiptTemplates: ReceiptTemplate[];
  readonly trustedOrigins: string[];
  /** The saved printers, without their USB identity. Absent in older backups. */
  readonly printers?: PrinterEntry[];
  readonly profiles?: Profile[];
}

const BUILT_IN_IDS = new Set([...LABEL_TEMPLATES, ...RECEIPT_TEMPLATES].map((t) => t.id));

export function buildBackup(settings: PrinterSettings): Backup {
  return {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    labelTemplates: loadLabelTemplates().filter((t) => !BUILT_IN_IDS.has(t.id)),
    receiptTemplates: loadReceiptTemplates().filter((t) => !BUILT_IN_IDS.has(t.id)),
    trustedOrigins: loadTrustedOrigins(),
    printers: (localPrinterStore.load() ?? []).map(({ identity, ...entry }) => entry),
    profiles: loadProfiles(),
  };
}

/** Checks the shape of a backup file. Returns the backup or throws with the first problem found. */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const b = data as Partial<Backup>;
  if (!b || typeof b !== 'object') throw new Error('The file does not contain a backup.');
  if (b.version !== BACKUP_VERSION) throw new Error(`Unsupported backup version: ${String(b.version)}.`);
  if (!Array.isArray(b.labelTemplates) || !Array.isArray(b.receiptTemplates) || !Array.isArray(b.trustedOrigins)) {
    throw new Error('The backup is missing its designs or trusted sites.');
  }
  for (const t of b.labelTemplates) {
    if (typeof t?.id !== 'string' || !Array.isArray(t.elements)) throw new Error('A label design in the backup is malformed.');
  }
  for (const t of b.receiptTemplates) {
    if (typeof t?.id !== 'string' || !Array.isArray(t.header)) throw new Error('A receipt design in the backup is malformed.');
  }
  return {
    ...(b as Backup),
    settings: b.settings ? sanitizeSettings(b.settings) : null,
    printers: b.printers === undefined ? undefined : normalizeEntries(b.printers),
    profiles: Array.isArray(b.profiles)
      ? b.profiles.filter((p) => typeof p?.name === 'string').map((p) => ({ name: p.name, settings: sanitizeSettings(p.settings) }))
      : undefined,
  };
}

/** Writes a backup into this computer's storage. Designs with the same id are replaced. */
export function applyBackup(backup: Backup, saveSettings: (s: PrinterSettings) => void): void {
  if (backup.settings) saveSettings(backup.settings);
  for (const t of backup.labelTemplates) saveLabelTemplate(t);
  for (const t of backup.receiptTemplates) saveReceiptTemplate(t);
  saveTrustedOrigins(backup.trustedOrigins.filter((o) => typeof o === 'string'));
  for (const p of backup.profiles ?? []) saveProfile(p.name, p.settings);
  if (backup.printers && backup.printers.length > 0) {
    // A printer already paired on this computer keeps its USB identity.
    const here = new Map((localPrinterStore.load() ?? []).map((e) => [e.id, e.identity]));
    localPrinterStore.save(backup.printers.map((e) => ({ ...e, identity: here.get(e.id) })));
  }
}
