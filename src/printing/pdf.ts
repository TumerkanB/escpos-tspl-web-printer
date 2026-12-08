/**
 * PDF output without a library: each page holds one JPEG picture filling the page. Used to save
 * receipts and labels as files (for archive, email or printing on an ordinary printer).
 */

const MM_TO_PT = 72 / 25.4;

export interface PdfPage {
  /** JPEG bytes of the picture. */
  readonly jpeg: Uint8Array;
  /** Picture size in pixels (used for the aspect ratio). */
  readonly widthPx: number;
  readonly heightPx: number;
  /** Page width in millimetres; the height follows the picture's proportions. */
  readonly widthMm: number;
}

/** Builds a PDF with one page per picture. Returns the file bytes. */
export function buildPdf(pages: readonly PdfPage[]): Uint8Array {
  if (pages.length === 0) throw new Error('A PDF needs at least one page.');
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? enc.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  // Object numbers: 1 catalog, 2 pages, then for each page: page, image, content.
  const pageObject = (i: number) => 3 + i * 3;
  const pageRefs = pages.map((_, i) => `${pageObject(i)} 0 R`).join(' ');
  const writeObject = (n: number, body: () => void) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
    body();
    push('\nendobj\n');
  };

  push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
  writeObject(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  writeObject(2, () => push(`<< /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >>`));

  pages.forEach((page, i) => {
    const pageW = page.widthMm * MM_TO_PT;
    const pageH = (page.heightPx / page.widthPx) * pageW;
    const pageN = pageObject(i);
    const imageN = pageN + 1;
    const contentN = pageN + 2;
    const content = `q ${pageW.toFixed(2)} 0 0 ${pageH.toFixed(2)} 0 0 cm /Im${i} Do Q`;
    writeObject(pageN, () =>
      push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] ` +
          `/Resources << /XObject << /Im${i} ${imageN} 0 R >> >> /Contents ${contentN} 0 R >>`,
      ),
    );
    writeObject(imageN, () => {
      push(
        `<< /Type /XObject /Subtype /Image /Width ${page.widthPx} /Height ${page.heightPx} /ColorSpace /DeviceRGB ` +
          `/BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      );
      push(page.jpeg);
      push('\nendstream');
    });
    writeObject(contentN, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  });

  const count = 3 + pages.length * 3;
  const xref = length;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) push(`${String(offsets[n] ?? 0).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/** JPEG bytes of a canvas. */
export function canvasToJpeg(canvas: HTMLCanvasElement, quality = 0.92): Uint8Array {
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
