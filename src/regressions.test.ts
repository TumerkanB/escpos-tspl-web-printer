/** Each test here pins a bug that was found in review, so it cannot quietly come back. */
import { describe, expect, it } from 'vitest';
import { toCsv } from './data/csv';
import { readTable, priceChanges, validateLabel } from './data/table';
import { parseBackup } from './data/backup';
import { RECEIPT_58, SAMPLE_RECEIPT } from './data/defaults';
import { CloneError } from './printing/errors';
import { PrinterHub, normalizeEntries, type PrinterStore } from './printing/hub';
import { LabelJob, type LabelSink } from './printing/jobs';
import { sanitizeSettings } from './printing/printer';
import { productBarcode } from './render/barcode';
import { calibrationLabelHtml } from './render/calibration';
import { isDecimalComma, setDecimalComma } from './render/escape';
import { labelSizeWarning, renderLabelHtml, type LabelTemplate } from './render/labels';
import { renderReceiptHtml } from './render/receipts';

describe('barcodes print the number the product has', () => {
  it('prints an EAN-8 as EAN-8', () => {
    const code = productBarcode('96385074', '1');
    expect(code.modules).toHaveLength(67);
    expect(code.text).toBe('9638 5074');
  });

  it('reads 12 digits with a valid check digit as UPC-A', () => {
    expect(productBarcode('036000291452', '1').text).toBe('0 036000 291452');
  });

  it('keeps text and wrong check digits as Code 128 instead of inventing a number', () => {
    expect(productBarcode('AB-100', '1').text).toBe('AB-100');
    expect(productBarcode('4006381333939', '1').text).toBe('4006381333939');
  });

  it('draws a valid barcode for a product whose code has letters', () => {
    const code = productBarcode(undefined, 'SKU-A1');
    expect(code.text).toBe('SKU-A1');
    expect(code.modules).toMatch(/^[01]+$/);
  });

  it('flags a wrong check digit in a spreadsheet', () => {
    expect(validateLabel({ name: 'x', code: '1', barcode: '4006381333939' }).join()).toMatch(/check digit/);
  });
});

describe('price changes', () => {
  const previous = { headers: ['Name', 'Code', 'Price'], rows: [['A', '1', '1.00'], ['B', '2', '2.00'], ['C', '3', '3.00']] };

  it('does not shift old prices when a row is left out', () => {
    const current = { headers: previous.headers, rows: [['', '1', '9.00'], ['B', '2', '8.00'], ['C', '3', '7.00']] };
    const result = priceChanges(previous, current, 'Code', 'Price', { name: 'Name', code: 'Code', price: 'Price' }, 2);
    expect(result.labels.map((l) => [l.name, l.oldPrice])).toEqual([['B', '2.00'], ['C', '3.00']]);
    expect(result.copies).toEqual([2, 2]);
    expect(result.issues).toHaveLength(1);
  });

  it('respects the row filter', () => {
    const current = { headers: previous.headers, rows: [['A', '1', '9.00'], ['B', '2', '8.00']] };
    const result = priceChanges(previous, current, 'Code', 'Price', { name: 'Name', code: 'Code' }, 1, { column: 'Name', value: 'B' });
    expect(result.labels.map((l) => l.name)).toEqual(['B']);
  });
});

describe('values from imported files', () => {
  const template = {
    id: 't',
    name: 't',
    widthMm: 48,
    heightMm: 25,
    elements: [
      { id: 'a', kind: 'text', x: '0"><img src=x onerror=alert(1)>', y: 0, w: 10, h: 5, text: 'hi', fontMm: 2, align: 'x"><b>' },
      { id: 'b', kind: 'image', x: 0, y: 0, w: 5, h: 5, src: 'https://example.com/track.png' },
    ],
  } as unknown as LabelTemplate;

  it('cannot inject markup or load remote pictures through a design', () => {
    const html = renderLabelHtml(template, { name: 'n', code: '1' });
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('<b>');
    expect(html).not.toContain('example.com');
  });

  it('keeps only well-typed settings', () => {
    const settings = sanitizeSettings({ labelWidthMm: '55mm<script>', density: 5, paperMm: 12 });
    expect(settings.labelWidthMm).toBe(55);
    expect(settings.density).toBe(5);
    expect(settings.paperMm).toBe(58);
  });

  it('cleans printers and settings in a backup', () => {
    const backup = parseBackup(
      JSON.stringify({
        version: 1,
        settings: { headWidthMm: 'x' },
        labelTemplates: [],
        receiptTemplates: [],
        trustedOrigins: [],
        printers: [{ id: 'p', name: 'P', role: 'nonsense' }, { broken: true }],
      }),
    );
    expect(backup.settings?.headWidthMm).toBe(48);
    expect(backup.printers).toHaveLength(1);
    expect(backup.printers?.[0]?.role).toBe('both');
  });
});

describe('label size warning', () => {
  const printer = { labelHeightMm: 25, headWidthMm: 48 };
  const size = (widthMm: number, heightMm: number) => ({ id: 'x', name: 'x', widthMm, heightMm, elements: [] }) as LabelTemplate;

  it('warns when the design would be cut off or scaled', () => {
    expect(labelSizeWarning(size(48, 25), printer)).toBeNull();
    expect(labelSizeWarning(size(48, 30), printer)).toMatch(/cut off/);
    expect(labelSizeWarning(size(60, 30), printer)).toMatch(/scaled down/);
  });
});

describe('label jobs', () => {
  const items = Array.from({ length: 20 }, () => ({ draw: async () => ({}) as HTMLCanvasElement, copies: 1 }));

  it('does not send a batch again when only a clone failed', async () => {
    let calls = 0;
    const sink: LabelSink = {
      async printLabels() {
        calls++;
        if (calls === 1) throw new CloneError('kitchen is off');
      },
    };
    const job = new LabelJob(items, sink, 'Clone', 10);
    await job.start();
    expect(calls).toBe(1);
    expect(job.snapshot).toMatchObject({ status: 'failed', done: 10 });
    await job.resume();
    expect(calls).toBe(2);
    expect(job.snapshot.status).toBe('done');
  });

  it('can be cancelled while paused', async () => {
    let job!: LabelJob;
    job = new LabelJob(items, { printLabels: async () => job.pause() }, 'Cancel', 10);
    await job.start();
    expect(job.snapshot.status).toBe('paused');
    job.cancel();
    expect(job.snapshot.status).toBe('cancelled');
  });
});

describe('printer list', () => {
  it('stays empty after the user removed every printer', () => {
    const store: PrinterStore = { load: () => [], save: () => undefined };
    expect(new PrinterHub(store).list()).toEqual([]);
  });

  it('drops malformed entries', () => {
    expect(normalizeEntries('nonsense')).toEqual([]);
  });
});

describe('CSV downloads', () => {
  it('stops spreadsheet formulas but keeps plain negative numbers', () => {
    expect(toCsv([['=HYPERLINK("x")', '-10%', '-1.50', '@cmd']])).toBe(`"'=HYPERLINK(""x"")","-10%","-1.50","'@cmd"`);
  });

  it('strips a leading UTF-8 BOM from CSV files', async () => {
    const file = { name: 'bom.csv', text: async () => '\uFEFFName,Code\nTea,001' } as File;
    const table = await readTable(file);
    expect(table.headers).toEqual(['Name', 'Code']);
    expect(table.rows).toEqual([['Tea', '001']]);
  });
});

describe('decimal comma and receipt defaults', () => {
  it('formats extraDiscount with decimal comma and hides empty optional receipt lines', () => {
    setDecimalComma(true);
    try {
      expect(isDecimalComma()).toBe(true);
      const html = renderReceiptHtml(RECEIPT_58, SAMPLE_RECEIPT);
      expect(html).toContain('-18,75');
      expect(html).toContain('Date: 08.12.2026');
      expect(html).not.toContain('Data:');
      const minimal = renderReceiptHtml(RECEIPT_58, { businessName: 'Shop', total: '5.00', items: [], payments: [] });
      expect(minimal).not.toContain('Till:');
      expect(minimal).not.toContain('Date:');
      expect(minimal).not.toContain('Receipt:');
    } finally {
      setDecimalComma(false);
    }
  });

  it('centers the calibration crosshair and clears the left ruler ticks', () => {
    const html = calibrationLabelHtml({
      printWidthMm: 48,
      labelWidthMm: 55,
      heightMm: 25,
      offsetXMm: 0,
      offsetYMm: 0,
      gapMm: 2,
    });
    expect(html).toContain('left:22mm;top:12.4mm;width:4mm;height:0.2mm');
    expect(html).toContain('left:23.9mm;top:10.5mm;width:0.2mm;height:4mm');
    expect(html).toContain('left:4mm;');
    expect(html).not.toContain('font:1.6mm/1 Arial,sans-serif">0<');
    const wide = calibrationLabelHtml({
      printWidthMm: 72,
      labelWidthMm: 72,
      heightMm: 25,
      offsetXMm: 0,
      offsetYMm: 0,
      gapMm: 2,
    });
    expect(wide).toContain('>65<');
    expect(wide).not.toContain('>70<');
  });
});
