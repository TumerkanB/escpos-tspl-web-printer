import { describe, expect, it } from 'vitest';
import { PrinterHub, type PrinterEntry, type PrinterStore } from './hub';

function memoryStore(initial: PrinterEntry[] | null = null) {
  let saved: PrinterEntry[] | null = initial;
  const store: PrinterStore = {
    load: () => saved,
    save: (entries) => {
      saved = [...entries];
    },
  };
  return { store, read: () => saved };
}

describe('PrinterHub', () => {
  it('turns the existing single printer into "Printer 1" on first run', () => {
    const { store, read } = memoryStore();
    const hub = new PrinterHub(store);
    expect(hub.list()).toHaveLength(1);
    expect(hub.list()[0]).toMatchObject({ name: 'Printer 1', role: 'both', isDefault: true });
    expect(read()).toHaveLength(1);
  });

  it('gives one default printer per role and keeps the first one', () => {
    const { store } = memoryStore([]);
    const hub = new PrinterHub(store);
    // The starting list is empty, so the constructor made "Printer 1"; start from a clean list instead.
    for (const e of hub.list()) hub.remove(e.id);
    const label = hub.add('Label printer', 'label');
    const receipt = hub.add('Receipt printer', 'receipt');
    const label2 = hub.add('Second label printer', 'label');
    expect(hub.get(label)?.isDefault).toBe(true);
    expect(hub.get(receipt)?.isDefault).toBe(true);
    expect(hub.get(label2)?.isDefault).toBe(false);
  });

  it('uses the default printer for each role', () => {
    const { store } = memoryStore([]);
    const hub = new PrinterHub(store);
    for (const e of hub.list()) hub.remove(e.id);
    const label = hub.add('Label', 'label');
    const label2 = hub.add('Shelf label', 'label');
    hub.add('Receipt', 'receipt');
    expect(hub.forRole('label')).toBe(hub.printer(label));
    hub.update(label2, { isDefault: true });
    expect(hub.forRole('label')).toBe(hub.printer(label2));
    expect(hub.get(label)?.isDefault).toBe(false);
  });

  it('serves receipts and labels from one "both" printer', () => {
    const { store } = memoryStore([]);
    const hub = new PrinterHub(store);
    for (const e of hub.list()) hub.remove(e.id);
    const both = hub.add('Shared', 'both');
    expect(hub.forRole('label')).toBe(hub.printer(both));
    expect(hub.forRole('receipt')).toBe(hub.printer(both));
  });

  it('returns nothing for a role with no printer', () => {
    const { store } = memoryStore([]);
    const hub = new PrinterHub(store);
    for (const e of hub.list()) hub.remove(e.id);
    expect(hub.forRole('receipt')).toBeNull();
  });

  it('saves every change and removes a printer', () => {
    const { store, read } = memoryStore([]);
    const hub = new PrinterHub(store);
    for (const e of hub.list()) hub.remove(e.id);
    const id = hub.add('Temporary', 'label');
    expect(read()?.some((e) => e.id === id)).toBe(true);
    hub.update(id, { name: 'Renamed' });
    expect(read()?.find((e) => e.id === id)?.name).toBe('Renamed');
    hub.remove(id);
    expect(read()?.some((e) => e.id === id)).toBe(false);
  });

  it('keeps settings per printer', () => {
    const { store } = memoryStore([]);
    const hub = new PrinterHub(store);
    for (const e of hub.list()) hub.remove(e.id);
    const receipt = hub.add('Receipt', 'receipt');
    const label = hub.add('Label', 'label');
    const current = hub.get(receipt)!.settings;
    hub.setSettings(receipt, { ...current, paperMm: 80 });
    expect(hub.get(receipt)?.settings.paperMm).toBe(80);
    expect(hub.get(label)?.settings.paperMm).not.toBe(80);
  });
});

describe('clone printers', () => {
  it('saves the clone list and drops a removed printer from it', () => {
    const { store, read } = memoryStore([]);
    const hub = new PrinterHub(store);
    for (const e of hub.list()) hub.remove(e.id);
    const pos = hub.add('POS receipt', 'receipt');
    const kitchen = hub.add('Kitchen copy', 'receipt');
    hub.setClones(pos, [kitchen, pos]);
    expect(hub.get(pos)?.mirrorIds).toEqual([kitchen]);
    expect(read()?.find((e) => e.id === pos)?.mirrorIds).toEqual([kitchen]);
    hub.remove(kitchen);
    expect(hub.get(pos)?.mirrorIds).toEqual([]);
  });
});
