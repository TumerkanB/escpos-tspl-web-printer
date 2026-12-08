import { describe, expect, it } from 'vitest';
import { escPosRasterJob } from './escpos';
import type { MonoImage } from './raster';

const image = (heightDots: number): MonoImage => ({
  widthDots: 384,
  heightDots,
  bytesPerRow: 48,
  bits: new Uint8Array(48 * heightDots),
});

describe('ESC/POS raster job', () => {
  it('resets the printer first and cuts at the end', () => {
    const job = escPosRasterJob(image(10));
    expect([...job.slice(0, 2)]).toEqual([0x1b, 0x40]);
    expect([...job.slice(-4)]).toEqual([0x1d, 0x56, 0x42, 0x00]);
  });

  it('sends the image in bands of 64 rows', () => {
    const job = escPosRasterJob(image(130), { cut: false });
    const header = [0x1d, 0x76, 0x30, 0x00];
    let count = 0;
    for (let i = 0; i + 4 <= job.length; i++) {
      if (header.every((b, k) => job[i + k] === b)) count++;
    }
    expect(count).toBe(3); // 64 + 64 + 2 rows
  });

  it('states the width in bytes and the rows of each band', () => {
    const job = escPosRasterJob(image(64), { cut: false });
    // After ESC @ (2 bytes), GS v 0 m is 4 bytes, then xL xH yL yH: 48 bytes per row, 64 rows.
    expect([...job.slice(6, 10)]).toEqual([48, 0, 64, 0]);
  });
});
