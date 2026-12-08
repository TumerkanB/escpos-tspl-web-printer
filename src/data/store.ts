import type { LabelTemplate } from '../render/labels';
import type { ReceiptTemplate } from '../render/receipts';
import { LABEL_TEMPLATES, RECEIPT_TEMPLATES } from './defaults';

const LABELS_KEY = 'thermelo.label-templates';
const RECEIPTS_KEY = 'thermelo.receipt-templates';
const ORIGINS_KEY = 'thermelo.trusted-origins';
const TOKEN_KEY = 'thermelo.bridge-token';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Built-in designs first, then the ones saved on this computer. */
export function loadLabelTemplates(): LabelTemplate[] {
  return [...LABEL_TEMPLATES, ...read<LabelTemplate[]>(LABELS_KEY, [])];
}

export function loadReceiptTemplates(): ReceiptTemplate[] {
  return [...RECEIPT_TEMPLATES, ...read<ReceiptTemplate[]>(RECEIPTS_KEY, [])];
}

/** Saves a design. A design with the id of a saved one replaces it; built-in ids are not saved over. */
export function saveLabelTemplate(template: LabelTemplate): void {
  const saved = read<LabelTemplate[]>(LABELS_KEY, []).filter((t) => t.id !== template.id);
  localStorage.setItem(LABELS_KEY, JSON.stringify([...saved, template]));
}

export function saveReceiptTemplate(template: ReceiptTemplate): void {
  const saved = read<ReceiptTemplate[]>(RECEIPTS_KEY, []).filter((t) => t.id !== template.id);
  localStorage.setItem(RECEIPTS_KEY, JSON.stringify([...saved, template]));
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Sites allowed to print through the embedded API (see src/bridge). Empty = none. */
export function loadTrustedOrigins(): string[] {
  return read<string[]>(ORIGINS_KEY, []);
}

export function saveTrustedOrigins(origins: string[]): void {
  localStorage.setItem(ORIGINS_KEY, JSON.stringify(origins));
}

/** The shared secret for embedded requests, or null when none is set. */
export function loadBridgeToken(): string | null {
  return read<string | null>(TOKEN_KEY, null) || null;
}

export function saveBridgeToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  else localStorage.removeItem(TOKEN_KEY);
}

/** A random secret of 32 hex characters. */
export function generateToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
