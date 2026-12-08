import { useSyncExternalStore } from 'react';

/** One language: a flat map from text keys to translated text. "_name" is the language's own name. */
export type Pack = Record<string, string>;

const KEY = 'thermelo.language';
const DEFAULT_LANGUAGE = 'en';

// Every JSON file in ./packs is a language. Adding a file adds the language; no code changes.
const packs = import.meta.glob<Pack>('./packs/*.json', { eager: true, import: 'default' });

const byCode = new Map<string, Pack>();
for (const [path, pack] of Object.entries(packs)) {
  const code = path.replace('./packs/', '').replace('.json', '');
  if (code !== 'template') byCode.set(code, pack);
}

const english = byCode.get(DEFAULT_LANGUAGE) ?? {};
let current = DEFAULT_LANGUAGE;
const listeners = new Set<() => void>();

function readSaved(): string {
  try {
    const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    return saved && byCode.has(saved) ? saved : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}
current = readSaved();

/** Installed languages as [code, own name], English first. */
export function languages(): Array<[string, string]> {
  return [...byCode.entries()]
    .map(([code, pack]) => [code, pack._name ?? code] as [string, string])
    .sort(([a], [b]) => (a === DEFAULT_LANGUAGE ? -1 : b === DEFAULT_LANGUAGE ? 1 : a.localeCompare(b)));
}

export function currentLanguage(): string {
  return current;
}

export function setLanguage(code: string): void {
  if (!byCode.has(code)) return;
  current = code;
  try {
    localStorage.setItem(KEY, code);
  } catch {
    // Storage is unavailable: the choice lasts for this page only.
  }
  listeners.forEach((l) => l());
}

/** Text for a key in the current language, then English, then the key itself. {name} is replaced by vars.name. */
export function t(key: string, vars: Record<string, string | number> = {}): string {
  const text = byCode.get(current)?.[key] ?? english[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

/** Re-renders the component when the language changes. */
export function useLanguage(): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    currentLanguage,
  );
}

/** Keys that the English pack has and another pack lacks, for checking a translation. */
export function missingKeys(code: string): string[] {
  const pack = byCode.get(code) ?? {};
  return Object.keys(english).filter((k) => !k.startsWith('_') && !(k in pack));
}
