import { describe, expect, it } from 'vitest';
import { buildPdf } from './pdf';

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

describe('PDF output', () => {
  it('writes a PDF header, one page per picture and the end marker', () => {
    const bytes = buildPdf([
      { jpeg, widthPx: 384, heightPx: 200, widthMm: 48 },
      { jpeg, widthPx: 384, heightPx: 200, widthMm: 48 },
    ]);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.match(/\/Type \/Page /g)?.length).toBe(2);
    expect(text).toContain('/Count 2');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('keeps the cross-reference offsets pointing at real objects', () => {
    const bytes = buildPdf([{ jpeg, widthPx: 10, heightPx: 10, widthMm: 80 }]);
    const text = new TextDecoder('latin1').decode(bytes);
    const xref = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(xref, xref + 4)).toBe('xref');
    const firstObject = text.match(/\n(\d{10}) 00000 n/)![1];
    expect(text.slice(Number(firstObject), Number(firstObject) + 6)).toBe('1 0 ob');
  });

  it('refuses an empty document', () => {
    expect(() => buildPdf([])).toThrow(/at least one page/);
  });
});
