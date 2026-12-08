import type { MonoImage } from './raster';

/** Rows sent per raster command. Small bands suit printers with little memory. */
const BAND_ROWS = 64;

/**
 * ESC/POS job for a receipt image: reset, the image as raster graphics (GS v 0) in bands, a paper
 * feed and a partial cut (printers without a cutter ignore the cut).
 */
export function escPosRasterJob(
  image: MonoImage,
  options: { feedLines?: number; cut?: boolean } = {},
): Uint8Array {
  const { feedLines = 4, cut = true } = options;
  const parts: Uint8Array[] = [new Uint8Array([0x1b, 0x40])]; // ESC @  reset
  for (let top = 0; top < image.heightDots; top += BAND_ROWS) {
    const rows = Math.min(BAND_ROWS, image.heightDots - top);
    parts.push(
      new Uint8Array([
        0x1d, 0x76, 0x30, 0x00, // GS v 0  raster bit image, normal density
        image.bytesPerRow & 0xff, image.bytesPerRow >> 8,
        rows & 0xff, rows >> 8,
      ]),
      image.bits.subarray(top * image.bytesPerRow, (top + rows) * image.bytesPerRow),
    );
  }
  parts.push(new Uint8Array([0x1b, 0x64, feedLines & 0xff])); // ESC d n  feed n lines
  if (cut) parts.push(new Uint8Array([0x1d, 0x56, 0x42, 0x00])); // GS V B 0  feed and partial cut
  return concat(parts);
}

export function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
