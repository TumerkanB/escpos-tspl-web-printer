import type { MonoImage } from './raster';
import { concat } from './escpos';

export interface TsplOptions {
  /** Label size in millimetres. */
  readonly widthMm: number;
  readonly heightMm: number;
  /** Gap between labels on the roll, in millimetres. */
  readonly gapMm: number;
  /** Turns the labels 180 degrees (for printers that feed them the other way round). */
  readonly rotate180?: boolean;
  /** Copies of each label. */
  readonly copies?: number;
  /** Print darkness, 0-15. */
  readonly density?: number;
  /** Print speed, 1-6 (lower is darker). */
  readonly speed?: number;
}

const ascii = (text: string) => new TextEncoder().encode(text);

/**
 * TSPL job for labels: one BITMAP per label, each printed `copies` times. In TSPL a 0 bit prints,
 * so the black-is-1 image is inverted before sending.
 */
export function tsplLabelJob(images: readonly MonoImage[], options: TsplOptions): Uint8Array {
  const { widthMm, heightMm, gapMm, rotate180 = false, copies = 1, density = 8, speed = 4 } = options;
  const parts: Uint8Array[] = [
    ascii(
      `SIZE ${widthMm} mm,${heightMm} mm\r\n` +
        `GAP ${gapMm} mm,0 mm\r\n` +
        `DIRECTION ${rotate180 ? 1 : 0},0\r\n` +
        `REFERENCE 0,0\r\n` +
        `DENSITY ${density}\r\n` +
        `SPEED ${speed}\r\n`,
    ),
  ];
  for (const image of images) {
    const inverted = image.bits.map((b) => ~b & 0xff);
    parts.push(
      ascii(`CLS\r\nBITMAP 0,0,${image.bytesPerRow},${image.heightDots},0,`),
      inverted,
      ascii(`\r\nPRINT 1,${copies}\r\n`),
    );
  }
  return concat(parts);
}
