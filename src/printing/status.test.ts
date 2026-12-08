import { describe, expect, it } from 'vitest';
import { decodeStatus, describeStatus } from './status';

describe('printer status', () => {
  it('reads a ready printer', () => {
    const s = decodeStatus(0x12, 0x12, 0x00); // bit 3 clear = online; no cover, paper or error bits
    expect(s.responding).toBe(true);
    expect(s.online).toBe(true);
    expect(describeStatus(s)).toBe('Ready');
  });

  it('reports an open cover', () => {
    const s = decodeStatus(0x12, 0x04, 0x00);
    expect(s.coverOpen).toBe(true);
    expect(describeStatus(s)).toBe('Cover open');
  });

  it('reports paper out before paper running low', () => {
    const out = decodeStatus(0x12, 0x12, 0x60);
    expect(out.paperOut).toBe(true);
    expect(out.paperLow).toBe(false);
    expect(describeStatus(out)).toBe('Out of paper');

    const low = decodeStatus(0x12, 0x12, 0x0c);
    expect(low.paperLow).toBe(true);
    expect(describeStatus(low)).toBe('Paper running low');
  });

  it('reports offline when bit 3 of the printer status is set', () => {
    expect(decodeStatus(0x1a, 0x12, 0x00).online).toBe(false);
  });

  it('reports no answer when nothing came back', () => {
    const s = decodeStatus(null, null, null);
    expect(s.responding).toBe(false);
    expect(describeStatus(s)).toBe('No answer from printer');
  });
});
