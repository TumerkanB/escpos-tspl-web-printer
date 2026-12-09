/** The last problems shown to the user, kept on this computer for support. */
export interface ErrorEntry {
  readonly at: string;
  readonly message: string;
}

const KEY = 'thermelo.errors';
const LIMIT = 10;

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
  } catch {
    // Storage unavailable: nothing is recorded.
  }
}

export function clearErrors(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY);
  } catch {
    // Storage unavailable.
  }
}
