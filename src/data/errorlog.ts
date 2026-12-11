/** The last problems shown to the user, kept on this computer for support. */
export interface ErrorEntry {
  readonly at: string;
  readonly message: string;
}

const KEY = 'thermelo.errors';
const LIMIT = 10;
const listeners = new Set<() => void>();

/** Subscribes to error log updates (added or cleared). Returns the unsubscribe function. */
export function subscribeErrors(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function loadErrors(): ErrorEntry[] {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ErrorEntry[]) : [];
  } catch {
    return [];
  }
}

/** Adds an error to the top of the log; only the last ten are kept. */
export function logError(message: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const next: ErrorEntry[] = [{ at: new Date().toISOString(), message }, ...loadErrors()].slice(0, LIMIT);
    localStorage.setItem(KEY, JSON.stringify(next));
    listeners.forEach((l) => l());
  } catch {
    // Storage unavailable: nothing is recorded.
  }
}

export function clearErrors(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY);
    listeners.forEach((l) => l());
  } catch {
    // Storage unavailable.
  }
}
