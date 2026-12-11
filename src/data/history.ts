import type { LabelData } from '../render/labels';
import type { ReceiptData, ReceiptTemplate } from '../render/receipts';

/** Recent print jobs, kept on this computer so you can see what was sent and whether it worked. */

/** Everything needed to draw and print the same job again. */
export type ReprintPayload =
  | { readonly kind: 'receipt'; readonly template: ReceiptTemplate; readonly data: ReceiptData }
  | { readonly kind: 'label'; readonly templateId: string; readonly data: LabelData; readonly copies: number };

export interface HistoryEntry {
  readonly id: string;
  readonly at: string;
  /** What was printed, e.g. "Receipt" or "Labels: products.csv (batch 2 of 5)". */
  readonly title: string;
  readonly kind: 'receipt' | 'labels';
  readonly copies: number;
  readonly ok: boolean;
  readonly error?: string;
  /** What is needed to print it again (design id and data). Absent for raw data. */
  readonly payload?: unknown;
}

const KEY = 'thermelo.history';
const LIMIT = 50;
const listeners = new Set<() => void>();

/** Subscribes to print history changes (added or cleared). Returns the unsubscribe function. */
export function subscribeHistory(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Browser storage, or null where there is none (for example in tests). */
function storage(): Storage | null {
  return typeof localStorage === 'undefined' ? null : localStorage;
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = storage()?.getItem(KEY);
    return raw ? (JSON.parse(raw) as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function addHistory(entry: Omit<HistoryEntry, 'id' | 'at'>): void {
  const store = storage();
  if (!store) return;
  const next: HistoryEntry = { ...entry, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString() };
  const list = [next, ...loadHistory()].slice(0, LIMIT);
  // Recording must never turn a successful print into a failed one (storage can be full).
  try {
    store.setItem(KEY, JSON.stringify(list));
  } catch {
    try {
      store.setItem(KEY, JSON.stringify(list.map(({ payload, ...rest }) => rest)));
    } catch {
      // Still no room: this job is not recorded.
    }
  }
  listeners.forEach((l) => l());
}

export function clearHistory(): void {
  storage()?.removeItem(KEY);
  listeners.forEach((l) => l());
}
