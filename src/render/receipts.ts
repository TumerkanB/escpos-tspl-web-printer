import { fill } from './escape';
import { qrSvg } from './qr';

export type ReceiptTextSize = 'normal' | 'large' | 'xlarge';

export interface ReceiptItem {
  readonly code: string;
  readonly name: string;
  readonly qty: string;
  /** Price per unit after the general discount, e.g. "187.49". */
  readonly unitPrice: string;
  /** Quantity times unit price, e.g. "187.49". */
  readonly amount: string;
  /** The cashier's extra discount on this item, e.g. "18.75", and as a percentage. */
  readonly extraDiscount?: string;
  readonly extraDiscountPercent?: string;
}

export interface ReceiptPayment {
  readonly name: string;
  readonly amount: string;
}

export interface TaxLine {
  /** Tax letter, e.g. "A", "D", "E". */
  readonly code: string;
  /** Rate, e.g. "18%". */
  readonly percent: string;
  readonly amount: string;
}

/** Everything a receipt can show. Missing values print as empty text. */
export interface ReceiptData {
  readonly businessName: string;
  readonly branchName?: string;
  readonly address?: string;
  readonly city?: string;
  readonly fiscalNumber?: string;
  readonly vatNumber?: string;
  readonly posId?: string;
  readonly cashier?: string;
  readonly receiptNo?: string;
  readonly date?: string;
  readonly items: readonly ReceiptItem[];
  readonly totalBeforeDiscount?: string;
  readonly discountValue?: string;
  readonly total: string;
  readonly payments: readonly ReceiptPayment[];
  readonly change?: string;
  readonly taxLines?: readonly TaxLine[];
  readonly verification?: string;
  /** Text for the QR code at the bottom of the receipt. */
  readonly qrText?: string;
}

export interface ReceiptLine {
  /**
   * Text with {tokens}. A tab splits the line into a left and a right part ("{name}\t{amount}").
   * The special lines {payments}, {taxLines}, {qr} and {rule} expand to payment rows, tax rows,
   * the QR code and a dashed rule.
   */
  readonly text: string;
  readonly align?: 'left' | 'center' | 'right';
  readonly bold?: boolean;
  readonly big?: boolean;
  /** Shown only when this field has a value: a receipt field, or an item field inside item lines. */
  readonly showWhen?: string;
}

export interface ReceiptTemplate {
  readonly id: string;
  readonly name: string;
  readonly paperMm: 58 | 80;
  readonly textSize: ReceiptTextSize;
  /** Printed before the items. */
  readonly header: readonly ReceiptLine[];
  /** Printed once for every item. Item tokens: {code} {name} {qty} {unitPrice} {amount} {extraDiscount} {extraDiscountPercent}. */
  readonly item: readonly ReceiptLine[];
  /** Printed after the items. */
  readonly footer: readonly ReceiptLine[];
}

/** Width of the drawing for each roll and text size, in CSS pixels. Narrower = bigger text. */
const LAYOUT_PX: Record<58 | 80, Record<ReceiptTextSize, number>> = {
  58: { normal: 230, large: 190, xlarge: 160 },
  80: { normal: 320, large: 270, xlarge: 230 },
};

export function receiptCssWidth(template: ReceiptTemplate): number {
  const roll = LAYOUT_PX[template.paperMm === 80 ? 80 : 58];
  return roll[template.textSize] ?? roll.normal;
}

const RULE = '<div style="border-top:0.3mm dashed #000;margin:1.2mm 0"></div>';

function lineHtml(line: ReceiptLine, values: Record<string, string>, data: ReceiptData | null): string {
  const size = line.big ? '1.25em' : '1em';
  const weight = line.bold ? 800 : 500;
  // Only known words reach the markup: designs can come from an imported file.
  const align = line.align === 'center' || line.align === 'right' ? line.align : 'left';
  const base = `font-size:${size};font-weight:${weight};`;
  if (line.text.trim() === '{rule}') return RULE;
  if (line.text.trim() === '{qr}') {
    const text = data?.qrText ?? '';
    return text ? `<div style="width:30mm;height:30mm;margin:1.5mm auto">${qrSvg(text)}</div>` : '';
  }
  if (line.text.trim() === '{payments}') {
    return (data?.payments ?? [])
      .map((p) => lineHtml({ ...line, text: '{name}\t{amount}' }, { name: p.name, amount: p.amount }, null))
      .join('');
  }
  if (line.text.trim() === '{taxLines}') {
    return (data?.taxLines ?? [])
      .map((t) => lineHtml({ ...line, text: 'Tax {code}={percent}\t{amount}' }, { code: t.code, percent: t.percent, amount: t.amount }, null))
      .join('');
  }
  const cells = line.text.split('\t');
  if (cells.length === 2) {
    return (
      `<div style="display:flex;justify-content:space-between;gap:2mm;${base}">` +
      `<span style="min-width:0;overflow-wrap:anywhere">${fill(cells[0]!, values)}</span>` +
      `<span style="white-space:nowrap">${fill(cells[1]!, values)}</span></div>`
    );
  }
  return `<div style="text-align:${align};${base}overflow-wrap:anywhere">${fill(line.text, values)}</div>`;
}

function summaryValues(data: ReceiptData): Record<string, string> {
  return {
    businessName: data.businessName,
    branchName: data.branchName ?? '',
    address: data.address ?? '',
    city: data.city ?? '',
    fiscalNumber: data.fiscalNumber ?? '',
    vatNumber: data.vatNumber ?? '',
    posId: data.posId ?? '',
    cashier: data.cashier ?? '',
    receiptNo: data.receiptNo ?? '',
    date: data.date ?? '',
    totalBeforeDiscount: data.totalBeforeDiscount ?? '',
    discountValue: data.discountValue ?? '',
    total: data.total,
    change: data.change ?? '',
    verification: data.verification ?? '',
  };
}

function visible(line: ReceiptLine, data: ReceiptData): boolean {
  return !line.showWhen || Boolean((data as unknown as Record<string, unknown>)[line.showWhen]);
}

/** The HTML of a whole receipt. Its height follows the content; measure it before drawing. */
export function renderReceiptHtml(template: ReceiptTemplate, data: ReceiptData): string {
  const summary = summaryValues(data);
  const header = template.header.filter((l) => visible(l, data)).map((l) => lineHtml(l, summary, data));
  const items = data.items.flatMap((item) => {
    const values = {
      code: item.code,
      name: item.name,
      qty: item.qty,
      unitPrice: item.unitPrice,
      amount: item.amount,
      extraDiscount: item.extraDiscount ?? '',
      extraDiscountPercent: item.extraDiscountPercent ?? '',
    };
    return template.item
      .filter((l) => !l.showWhen || Boolean((values as Record<string, string>)[l.showWhen]))
      .map((l) => lineHtml(l, values, null));
  });
  const footer = template.footer.filter((l) => visible(l, data)).map((l) => lineHtml(l, summary, data));
  const width = receiptCssWidth(template);
  return (
    `<div style="width:${width}px;padding:3px 4px;font-size:${template.textSize === 'normal' ? 12 : 14}px;line-height:1.25;color:#000;background:#fff">` +
    header.join('') +
    items.join('') +
    footer.join('') +
    '</div>'
  );
}

