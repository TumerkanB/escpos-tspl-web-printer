import type { PrinterSettings } from '../printing/printer';

/** Named sets of printer settings (for example one per printer model). Saved on this computer. */
export interface Profile {
  readonly name: string;
  readonly settings: PrinterSettings;
}

const KEY = 'thermelo.profiles';

export function loadProfiles(): Profile[] {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Profile[]) : [];
  } catch {
    return [];
  }
}

function store(profiles: Profile[]): void {
  if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(profiles));
}

/** Saves a profile under a name; an existing profile with that name is replaced. */
export function saveProfile(name: string, settings: PrinterSettings): void {
  const clean = name.trim();
  if (!clean) throw new Error('A profile needs a name.');
  store([...loadProfiles().filter((p) => p.name !== clean), { name: clean, settings }]);
}

export function deleteProfile(name: string): void {
  store(loadProfiles().filter((p) => p.name !== name));
}
