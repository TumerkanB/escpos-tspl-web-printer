/**
 * Image helpers for thermal printers. Printers print 8 dots per millimetre (203 dpi). An image is
 * turned into one bit per dot: 1 = black, packed 8 dots per byte, leftmost dot in the highest bit.
 */

export const DOTS_PER_MM = 8;

/** A one-bit image ready for a printer command. */
export interface MonoImage {
  readonly widthDots: number;
  readonly heightDots: number;
  readonly bytesPerRow: number;
  readonly bits: Uint8Array;
}

/**
 * Converts a canvas to one-bit black and white. A dot is black when its brightness is below
 * `threshold` (0-255). Transparent pixels count as white.
 */
export function canvasToMono(canvas: HTMLCanvasElement, threshold = 190, dither = false): MonoImage {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('The browser could not read the print image.');
  const { width, height } = canvas;
  const pixels = ctx.getImageData(0, 0, width, height).data;
  // Brightness per dot (0-255), with transparent pixels counted as white.
  const lum = new Float32Array(width * height);
  for (let i = 0, p = 0; i < pixels.length; i += 4, p++) {
    const alpha = pixels[i + 3]! / 255;
    lum[p] = (0.299 * pixels[i]! + 0.587 * pixels[i + 1]! + 0.114 * pixels[i + 2]!) * alpha + 255 * (1 - alpha);
  }
  const bytesPerRow = Math.ceil(width / 8);
  const bits = new Uint8Array(bytesPerRow * height);
  if (dither) ditherFloydSteinberg(lum, width, height, threshold);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (lum[y * width + x]! < threshold) bits[y * bytesPerRow + (x >> 3)]! |= 0x80 >> (x & 7);
    }
  }
  return { widthDots: width, heightDots: height, bytesPerRow, bits };
}

/**
 * Floyd-Steinberg dithering: the error of each dot is spread onto its neighbours, so photos and
 * gradients keep their tones on a one-bit printer. Turns `lum` into 0 or 255 in place.
 */
export function ditherFloydSteinberg(lum: Float32Array, width: number, height: number, threshold: number): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const old = lum[i]!;
      const next = old < threshold ? 0 : 255;
      const err = old - next;
      lum[i] = next;
      if (x + 1 < width) lum[i + 1]! += (err * 7) / 16;
      if (y + 1 < height) {
        if (x > 0) lum[i + width - 1]! += (err * 3) / 16;
        lum[i + width]! += (err * 5) / 16;
        if (x + 1 < width) lum[i + width + 1]! += (err * 1) / 16;
      }
    }
  }
}

/**
 * Places an image on a canvas exactly `widthDots` wide (the printer's head width). A wider image
 * is scaled down to fit. `offsetXDots` / `offsetYDots` move it right / down, to line it up with
 * the label on the roll. `heightDots` (optional) sets the canvas height; otherwise it follows the
 * scaled image.
 */
export function fitToHead(
  source: HTMLCanvasElement,
  widthDots: number,
  options: { offsetXDots?: number; offsetYDots?: number; heightDots?: number } = {},
): HTMLCanvasElement {
  const scale = Math.min(1, widthDots / source.width);
  const drawnWidth = Math.round(source.width * scale);
  const drawnHeight = Math.round(source.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = widthDots;
  canvas.height = options.heightDots ?? drawnHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The browser could not draw the print image.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(
    source,
    Math.round(options.offsetXDots ?? 0),
    Math.round(options.offsetYDots ?? 0),
    drawnWidth,
    drawnHeight,
  );
  return canvas;
}
