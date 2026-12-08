import { barsSvg, code128Modules, ean13Modules, normalizeEan13 } from './barcode';
import { CSS_PX_PER_MM } from './html';
import { esc, fill } from './escape';
import { qrSvg } from './qr';

/** The product data a label can show. Empty values hide the elements that need them. */
export interface LabelData {
  readonly name: string;
  readonly code: string;
  readonly barcode?: string;
  readonly brand?: string;
  readonly category?: string;
  readonly sku?: string;
  /** Price the customer pays, e.g. "187.49". */
  readonly price?: string;
  /** Old price, struck through when the label shows a discount, e.g. "208.32". */
  readonly oldPrice?: string;
  /** Discount text, e.g. "-10%". */
  readonly discount?: string;
  /** Free text for QR elements. */
  readonly qrText?: string;
  /** Serial number, for {serial}. */
  readonly serial?: string;
  /** Expiry date text, for {expiry}. */
  readonly expiry?: string;
}

export type Align = 'left' | 'center' | 'right';

interface Box {
  readonly id: string;
  /** Position and size in millimetres from the label's top left corner. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** The element is left out when this data field is empty. */
  readonly showWhen?: keyof LabelData;
}

export interface TextElement extends Box {
  readonly kind: 'text';
  /** Text with {tokens}, e.g. "{name}" or "{price} €". */
  readonly text: string;
  readonly fontMm: number;
  readonly bold?: boolean;
  readonly align?: Align;
  readonly mono?: boolean;
  readonly uppercase?: boolean;
  readonly lineThrough?: boolean;
  /** Longest number of lines before the text is cut with "…". */
  readonly maxLines?: number;
  /** Shrinks the text (down to 1.2 mm) until it fits the box. */
  readonly fit?: boolean;
}

export interface BarcodeElement extends Box {
  readonly kind: 'barcode';
  /** EAN-13 for retail product numbers (default); Code 128 for any text. */
  readonly format?: 'EAN13' | 'CODE128';
}

export interface QrElement extends Box {
  readonly kind: 'qr';
  /** Text to encode, with {tokens}; defaults to the data's qrText. */
  readonly text?: string;
}

export interface RectElement extends Box {
  readonly kind: 'rect';
  /** Filled rectangle (a rule line) when true, otherwise a frame. */
  readonly fill?: boolean;
  readonly strokeMm?: number;
}

export interface ImageElement extends Box {
  readonly kind: 'image';
  /** PNG or JPEG as a data URL. Shown inside the box, scaled to fit. */
  readonly src: string;
}

export type LabelElement = TextElement | BarcodeElement | QrElement | RectElement | ImageElement;

export interface LabelTemplate {
  readonly id: string;
  readonly name: string;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly elements: readonly LabelElement[];
}

const DIGITS_MM = 1.8;

/** Smallest font size that auto-fit will use, in mm. */
export const MIN_FIT_FONT_MM = 1.2;

/**
 * The HTML of one label, sized in millimetres. Used for both the preview and the printout.
 * `fontSizes` overrides the font size of elements by id (set by auto-fit).
 */
export function renderLabelHtml(template: LabelTemplate, data: LabelData, fontSizes: Readonly<Record<string, number>> = {}): string {
  const values: Record<string, string> = {
    name: data.name,
    code: data.code,
    brand: data.brand ?? '',
    category: data.category ?? '',
    sku: data.sku ?? '',
    price: data.price ?? '',
    oldPrice: data.oldPrice ?? '',
    discount: data.discount ?? '',
    serial: data.serial ?? '',
    expiry: data.expiry ?? '',
    currency: '€',
  };
  const ean = normalizeEan13(data.barcode, data.code);
  const parts: string[] = [];
  for (const el of template.elements) {
    if (el.showWhen && !data[el.showWhen]) continue;
    const pos = `left:${el.x}mm;top:${el.y}mm;width:${el.w}mm;height:${el.h}mm;`;
    const id = `data-id="${esc(el.id)}"`;
    if (el.kind === 'text') {
      const lines = el.maxLines ?? 1;
      const clamp = lines > 1
        ? `display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${lines};`
        : 'white-space:nowrap;text-overflow:clip;';
      const style =
        `${pos}font-size:${fontSizes[el.id] ?? el.fontMm}mm;line-height:1.1;` +
        `font-weight:${el.bold ? 800 : 500};text-align:${el.align ?? 'left'};` +
        (el.mono ? "font-family:Consolas,'Courier New',monospace;" : '') +
        (el.uppercase ? 'text-transform:uppercase;letter-spacing:0.25mm;' : '') +
        (el.lineThrough ? 'text-decoration:line-through;text-decoration-thickness:0.25mm;' : '') +
        `overflow:hidden;${clamp}`;
      parts.push(`<div ${id} style="position:absolute;${style}">${fill(el.text, values)}</div>`);
    } else if (el.kind === 'barcode') {
      const barH = Math.max(1, el.h - DIGITS_MM);
      const isCode128 = el.format === 'CODE128';
      const value = isCode128 ? (data.barcode || data.code || '0') : ean;
      const modules = isCode128 ? code128Modules(value) : ean13Modules(ean);
      const digits = isCode128 ? value : `${ean[0]} ${ean.slice(1, 7)} ${ean.slice(7)}`;
      parts.push(
        `<div ${id} style="position:absolute;${pos}">` +
          `<div style="height:${barH}mm">${barsSvg(modules)}</div>` +
          `<div style="height:${DIGITS_MM}mm;font:600 ${DIGITS_MM * 0.8}mm/1 Consolas,'Courier New',monospace;letter-spacing:0.3mm;text-align:center;white-space:nowrap;padding-top:0.2mm;overflow:hidden">${esc(digits)}</div>` +
          `</div>`,
      );
    } else if (el.kind === 'qr') {
      const text = el.text ? fill(el.text, values) : data.qrText ?? '';
      if (text) parts.push(`<div style="position:absolute;${pos}">${qrSvg(text)}</div>`);
    } else if (el.kind === 'image') {
      parts.push(`<div ${id} style="position:absolute;${pos}"><img src="${esc(el.src)}" alt="" style="width:100%;height:100%;object-fit:contain"/></div>`);
    } else {
      const border = el.fill ? '' : `box-sizing:border-box;border:${el.strokeMm ?? 0.3}mm solid #000;`;
      const background = el.fill ? 'background:#000;' : '';
      parts.push(`<div style="position:absolute;${pos}${background}${border}"></div>`);
    }
  }
  return `<div style="position:relative;width:${template.widthMm}mm;height:${template.heightMm}mm;overflow:hidden;background:#fff">${parts.join('')}</div>`;
}

/** Size of a label in CSS pixels, for drawing it. */
export function labelCssSize(template: LabelTemplate): { width: number; height: number } {
  return { width: template.widthMm * CSS_PX_PER_MM, height: template.heightMm * CSS_PX_PER_MM };
}
