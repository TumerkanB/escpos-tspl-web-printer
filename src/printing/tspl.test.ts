import { describe, expect, it } from 'vitest';
import { tsplLabelJob } from './tspl';
import type { MonoImage } from './raster';

const text = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);

describe('TSPL label job', () => {
  it('sets the label size, gap and density', () => {
    const job = text(tsplLabelJob([], { widthMm: 55, heightMm: 25, gapMm: 2 }));
    expect(job).toContain('SIZE 55 mm,25 mm');
    expect(job).toContain('GAP 2 mm,0 mm');
    expect(job).toContain('DENSITY 8');
  });

  it('inverts the bitmap, because a 0 bit prints in TSPL', () => {
    // One black dot (0x80) is sent as 0x7f: the bit for "print" is 0.
    const image: MonoImage = { widthDots: 8, heightDots: 1, bytesPerRow: 1, bits: new Uint8Array([0x80]) };
    const job = tsplLabelJob([image], { widthMm: 55, heightMm: 25, gapMm: 2 });
    const header = new TextEncoder().encode('BITMAP 0,0,1,1,0,');
    const at = job.findIndex((_, i) => header.every((b, k) => job[i + k] === b));
    expect(at).toBeGreaterThan(0);
    expect(job[at + header.length]).toBe(0x7f);
  });

  it('prints each label with the copies count', () => {
    const image: MonoImage = { widthDots: 8, heightDots: 1, bytesPerRow: 1, bits: new Uint8Array([0]) };
    const job = text(tsplLabelJob([image], { widthMm: 55, heightMm: 25, gapMm: 2, copies: 3 }));
    expect(job).toContain('PRINT 1,3');
  });
});
