/**
 * Draws HTML (inline styles only) to a canvas. The markup goes into an SVG foreignObject, which the
 * browser paints like a page, then the picture is copied to the canvas at `widthDots`.
 */

export const CSS_PX_PER_MM = 96 / 25.4;

const FONT = "'Segoe UI', Arial, sans-serif";

/** Draws `html` (cssWidth x cssHeight CSS px) onto a canvas `widthDots` wide, keeping proportions. */
export async function htmlToCanvas(
  html: string,
  cssWidth: number,
  cssHeight: number,
  widthDots: number,
): Promise<HTMLCanvasElement> {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${cssWidth}" height="${cssHeight}">` +
    `<foreignObject x="0" y="0" width="${cssWidth}" height="${cssHeight}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${cssWidth}px;height:${cssHeight}px;background:#fff;color:#000;font-family:${FONT};overflow:hidden;box-sizing:border-box">${html}</div>` +
    `</foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = widthDots;
  canvas.height = Math.round((cssHeight / cssWidth) * widthDots);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The browser could not draw the print image.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The height the markup needs when laid out `cssWidth` wide (for receipts, whose length varies). */
export async function measureHeight(html: string, cssWidth: number): Promise<number> {
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${cssWidth}px;background:#fff;color:#000;font-family:${FONT};box-sizing:border-box`;
  host.innerHTML = html;
  document.body.appendChild(host);
  try {
    await document.fonts.ready;
    return Math.ceil(host.getBoundingClientRect().height);
  } finally {
    host.remove();
  }
}
