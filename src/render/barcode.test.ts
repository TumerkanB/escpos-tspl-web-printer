import { describe, expect, it } from 'vitest';
import { ean13Checksum, ean13Modules, normalizeEan13 } from './barcode';

describe('EAN-13', () => {
  it('computes the GS1 check digit', () => {
    // 400638133393 is a known example whose check digit is 1.
    expect(ean13Checksum('400638133393')).toBe(1);
  });

  it('keeps a valid code and fixes a wrong check digit', () => {
    expect(normalizeEan13('4006381333931')).toBe('4006381333931');
    expect(normalizeEan13('4006381333939')).toBe('4006381333931');
  });

  it('pads short codes into the in-store 20 range', () => {
    const ean = normalizeEan13('', '986892');
    expect(ean.startsWith('20')).toBe(true);
    expect(ean).toHaveLength(13);
  });

  it('draws 95 modules with the start, middle and end guards', () => {
    const modules = ean13Modules('4006381333931');
    expect(modules).toHaveLength(95);
    expect(modules.startsWith('101')).toBe(true);
    expect(modules.endsWith('101')).toBe(true);
    expect(modules.slice(45, 50)).toBe('01010');
  });
});
