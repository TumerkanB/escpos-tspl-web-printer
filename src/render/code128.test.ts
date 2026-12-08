import { describe, expect, it } from 'vitest';
import { code128Modules } from './barcode';

describe('Code 128', () => {
  it('uses only bars and spaces, with 10-module quiet zones', () => {
    const modules = code128Modules('ABC-123');
    expect(modules).toMatch(/^[01]+$/);
    expect(modules.startsWith('0'.repeat(10))).toBe(true);
    expect(modules.endsWith('0'.repeat(10))).toBe(true);
  });

  it('gets longer with the text', () => {
    expect(code128Modules('123456').length).toBeGreaterThan(code128Modules('12').length);
  });

  it('starts with the start code B pattern (widths 2 1 1 2 1 4)', () => {
    // Bars and spaces alternate: 11 | 0 | 1 | 00 | 1 | 0000.
    const body = code128Modules('A').slice(10);
    expect(body.slice(0, 11)).toBe('11010010000');
  });
});
