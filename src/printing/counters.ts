/** Receipts and labels printed since the roll was last changed. Saved on this computer. */
export interface Counters {
  readonly receipts: number;
  readonly labels: number;
}

const KEY = 'thermelo.counters';

export function loadCounters(): Counters {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Counters>) : {};
    return { receipts: Number(saved.receipts) || 0, labels: Number(saved.labels) || 0 };
  } catch {
    return { receipts: 0, labels: 0 };
  }
}

function store(counters: Counters): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(counters));
  } catch {
    // Storage unavailable: the count lasts for this page only.
  }
}

/** Adds to the count for receipts or labels. */
export function bumpCounter(kind: 'receipt' | 'labels', amount: number): void {
  const c = loadCounters();
  store(kind === 'receipt' ? { ...c, receipts: c.receipts + amount } : { ...c, labels: c.labels + amount });
}

/** Sets one count back to zero, for example when a new roll is loaded. */
export function resetCounter(kind: 'receipt' | 'labels'): void {
  const c = loadCounters();
  store(kind === 'receipt' ? { ...c, receipts: 0 } : { ...c, labels: 0 });
}
