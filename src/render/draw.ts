import { receiptWidthDots } from '../printing/printer';
import { DOTS_PER_MM } from '../printing/raster';
import { htmlToCanvas, measureHeight, CSS_PX_PER_MM } from './html';
import { MIN_FIT_FONT_MM, labelCssSize, renderLabelHtml, type LabelData, type LabelTemplate, type TextElement } from './labels';
import { receiptCssWidth, renderReceiptHtml, type ReceiptData, type ReceiptTemplate } from './receipts';
import { qrModuleCount } from './qr';
import { fill, isDecimalComma } from './escape';

export interface LabelFit {
  /** Label markup with the auto-fitted font sizes. */
  readonly html: string;
  /** Texts that still do not fit at the smallest size. */
  readonly warnings: string[];
}

const FIT_CACHE_LIMIT = 500;
const fitCache = new Map<string, LabelFit>();

/**
 * Lays out a label and shrinks the elements marked "fit" until their text fits its box. Text that
 * still does not fit at the minimum size is reported in `warnings`.
 */
export async function fitLabel(template: LabelTemplate, data: LabelData): Promise<LabelFit> {
  // QR codes need at least 0.3 mm per module to scan reliably on a thermal print.
  const earlyWarnings: string[] = [];
  const warnOnce = (msg: string) => {
    if (!earlyWarnings.includes(msg)) earlyWarnings.push(msg);
  };
  for (const el of template.elements) {
    if (el.kind !== 'qr') continue;
    const text = el.text ? fill(el.text, { ...data }) : data.qrText ?? '';
    if (!text) continue;
    const modules = qrModuleCount(text);
    const mmPerModule = Math.min(el.w, el.h) / modules;
    if (mmPerModule < 0.3) warnOnce(`QR code is too dense for its box (${mmPerModule.toFixed(2)} mm per module, 0.3 is the minimum). Make the box bigger or the text shorter.`);
  }
  // Barcodes need a clear margin (quiet zone) on both sides, or the scanner cannot find their edges.
  for (const el of template.elements) {
    if (el.kind !== 'barcode') continue;
    if (el.x < 2 || el.x + el.w > template.widthMm - 2) {
      warnOnce('Barcode is closer than 2 mm to the label edge. Move it inward so it scans reliably.');
    }
  }
  const fitting = template.elements.filter(
    (e): e is TextElement => e.kind === 'text' && e.fit === true && (!e.showWhen || Boolean(data[e.showWhen])),
  );
  if (fitting.length === 0) return { html: renderLabelHtml(template, data), warnings: earlyWarnings };

  const key = JSON.stringify([template, data, isDecimalComma()]);
  const cached = fitCache.get(key);
  if (cached) return cached;

  const { width, height } = labelCssSize(template);
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;overflow:hidden`;
  host.innerHTML = renderLabelHtml(template, data);
  document.body.appendChild(host);
  const sizes: Record<string, number> = {};
  const warnings: string[] = [];
  try {
    await document.fonts.ready;
    for (const el of fitting) {
      const node = host.querySelector<HTMLElement>(`[data-id="${el.id}"]`);
      if (!node) continue;
      const fits = () => node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1;
      let size = el.fontMm;
      while (!fits() && size > MIN_FIT_FONT_MM) {
        size = Math.max(MIN_FIT_FONT_MM, Math.round((size - 0.1) * 10) / 10);
        node.style.fontSize = `${size}mm`;
      }
      if (!fits()) warnings.push(`"${node.textContent?.trim() ?? el.text}" does not fit: shorten the text or make its box larger.`);
      sizes[el.id] = size;
    }
  } finally {
    host.remove();
  }
  const result: LabelFit = { html: renderLabelHtml(template, data, sizes), warnings: [...warnings, ...earlyWarnings] };
  // Evict the oldest entry when full (Map keeps insertion order).
  if (fitCache.size >= FIT_CACHE_LIMIT) fitCache.delete(fitCache.keys().next().value as string);
  fitCache.set(key, result);
  return result;
}

/** A label drawn at its full size (the printer fits it to its head). */
export async function drawLabel(template: LabelTemplate, data: LabelData): Promise<HTMLCanvasElement> {
  const { width, height } = labelCssSize(template);
  const fit = await fitLabel(template, data);
  return htmlToCanvas(fit.html, width, height, Math.round(template.widthMm * DOTS_PER_MM));
}

/** A receipt drawn at the roll's printable width, as tall as its content. */
export async function drawReceipt(template: ReceiptTemplate, data: ReceiptData): Promise<HTMLCanvasElement> {
  const html = renderReceiptHtml(template, data);
  const cssWidth = receiptCssWidth(template);
  const cssHeight = await measureHeight(html, cssWidth);
  return htmlToCanvas(html, cssWidth, cssHeight, receiptWidthDots(template.paperMm));
}

export { CSS_PX_PER_MM };
