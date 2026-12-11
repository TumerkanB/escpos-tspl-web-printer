import type { LabelTemplate } from '../render/labels';
import type { ReceiptTemplate } from '../render/receipts';
import type { LabelData } from '../render/labels';
import type { ReceiptData } from '../render/receipts';

/** Label for a 55 × 25 mm roll on a 48 mm print head: laid out at 48 mm so nothing is cut or shrunk. */
export const LABEL_55X25: LabelTemplate = {
  id: 'label-55x25',
  name: '55 × 25 mm roll (PT260, 48 mm head)',
  widthMm: 48,
  heightMm: 25,
  elements: [
    { id: 'brand', kind: 'text', x: 1.5, y: 1, w: 26, h: 2.4, text: '{brand}', fontMm: 1.5, bold: true, uppercase: true, showWhen: 'brand' },
    { id: 'code', kind: 'text', x: 30, y: 1, w: 16.5, h: 2.4, text: '#{code}', fontMm: 1.5, bold: true, mono: true, align: 'right' },
    { id: 'name', kind: 'text', x: 1.5, y: 3.6, w: 26, h: 6.2, text: '{name}', fontMm: 2.2, bold: true, maxLines: 2 },
    { id: 'discount', kind: 'text', x: 30, y: 3.6, w: 16.5, h: 2.2, text: '{discount}', fontMm: 1.8, bold: true, align: 'right', showWhen: 'discount' },
    { id: 'oldprice', kind: 'text', x: 26, y: 6.0, w: 20.5, h: 2, text: '{oldPrice} {currency}', fontMm: 1.8, align: 'right', lineThrough: true, showWhen: 'oldPrice' },
    { id: 'price', kind: 'text', x: 24, y: 7.6, w: 22.5, h: 6.4, text: '{price} {currency}', fontMm: 4.8, bold: true, align: 'right', showWhen: 'price' },
    { id: 'barcode', kind: 'barcode', x: 2, y: 14.3, w: 43, h: 9.5 },
  ],
};

/** Label for a 50 × 30 mm roll: brand and code on top, name, price on its own line, barcode below. */
export const LABEL_50X30: LabelTemplate = {
  id: 'label-50x30',
  name: 'Product label 50 × 30 mm',
  widthMm: 50,
  heightMm: 30,
  elements: [
    { id: 'brand', kind: 'text', x: 1.8, y: 1.5, w: 26, h: 2.4, text: '{brand}', fontMm: 1.7, bold: true, uppercase: true, showWhen: 'brand' },
    { id: 'code', kind: 'text', x: 30, y: 1.5, w: 18.2, h: 2.4, text: '#{code}', fontMm: 1.7, bold: true, mono: true, align: 'right' },
    { id: 'name', kind: 'text', x: 1.8, y: 4.2, w: 46.4, h: 5, text: '{name}', fontMm: 2.7, bold: true, maxLines: 2 },
    { id: 'rule', kind: 'rect', x: 1.8, y: 9.4, w: 46.4, h: 0.3, fill: true },
    { id: 'oldprice', kind: 'text', x: 1.8, y: 10.2, w: 22, h: 2.2, text: '{oldPrice} {currency}', fontMm: 1.9, lineThrough: true, showWhen: 'oldPrice' },
    { id: 'discount', kind: 'text', x: 1.8, y: 12.6, w: 10, h: 2.2, text: '{discount}', fontMm: 1.8, bold: true, showWhen: 'discount' },
    { id: 'price', kind: 'text', x: 18, y: 10, w: 30.2, h: 6.6, text: '{price} {currency}', fontMm: 5.4, bold: true, align: 'right', showWhen: 'price' },
    { id: 'barcode', kind: 'barcode', x: 2, y: 17.4, w: 44, h: 10.8 },
  ],
};

/** A simple label of any size: name, code, price and barcode, placed by fractions of the height. */
function sizeTemplate(id: string, name: string, widthMm: number, heightMm: number): LabelTemplate {
  const w = widthMm - 3;
  return {
    id,
    name,
    widthMm,
    heightMm,
    elements: [
      { id: 'name', kind: 'text', x: 1.5, y: 1, w, h: heightMm * 0.3, text: '{name}', fontMm: Math.max(1.8, heightMm / 12), bold: true, maxLines: 2 },
      { id: 'code', kind: 'text', x: 1.5, y: heightMm * 0.36, w, h: 2.4, text: '#{code}', fontMm: 1.6, mono: true },
      { id: 'price', kind: 'text', x: 1.5, y: heightMm * 0.48, w, h: heightMm * 0.2, text: '{price} {currency}', fontMm: Math.max(2.5, heightMm / 6), bold: true, align: 'right', showWhen: 'price' },
      { id: 'barcode', kind: 'barcode', x: 2, y: heightMm * 0.74, w: widthMm - 4.5, h: heightMm * 0.2 },
    ],
  };
}

/** Sizes beyond the 48 mm head are fitted to the head by the printer. */
export const LABEL_TEMPLATES: readonly LabelTemplate[] = [
  LABEL_55X25,
  LABEL_50X30,
  sizeTemplate('label-40x25', '40 × 25 mm roll', 40, 25),
  sizeTemplate('label-60x40', '60 × 40 mm roll (fitted to 48 mm head)', 60, 40),
  sizeTemplate('label-70x50', '70 × 50 mm roll (fitted to 48 mm head)', 70, 50),
];

/** A receipt for 58 mm rolls: company, items, totals, payments, tax per letter, QR code. */
export const RECEIPT_58: ReceiptTemplate = {
  id: 'receipt-58',
  name: 'Receipt 58 mm',
  paperMm: 58,
  textSize: 'large',
  header: [
    { text: '{businessName}', align: 'center', bold: true, big: true },
    { text: '{branchName}', align: 'center', showWhen: 'branchName' },
    { text: '{address}', align: 'center', showWhen: 'address' },
    { text: '{city}', align: 'center', showWhen: 'city' },
    { text: 'Fiscal no.: {fiscalNumber}', align: 'center', showWhen: 'fiscalNumber' },
    { text: 'VAT no.: {vatNumber}', align: 'center', showWhen: 'vatNumber' },
    { text: '{rule}' },
    { text: 'Till: {posId}\t{cashier}', showWhen: 'posId' },
    { text: '{rule}' },
  ],
  item: [
    { text: '{code}\t{qty} x {unitPrice}' },
    { text: '{name}\t{amount}', bold: true },
    { text: 'Extra discount {extraDiscountPercent}\t-{extraDiscount}', showWhen: 'extraDiscount' },
  ],
  footer: [
    { text: '{rule}' },
    { text: 'Total before discount\t{totalBeforeDiscount}', showWhen: 'totalBeforeDiscount' },
    { text: 'Discount total\t-{discountValue}', showWhen: 'discountValue' },
    { text: 'TOTAL (EUR)\t{total}', bold: true, big: true },
    { text: '{payments}' },
    { text: 'Change\t{change}', bold: true, showWhen: 'change' },
    { text: '{taxLines}' },
    { text: '{rule}' },
    { text: 'Date: {date}', align: 'left', showWhen: 'date' },
    { text: 'Receipt: {receiptNo}', showWhen: 'receiptNo' },
    { text: 'Verification no.: {verification}', align: 'center', showWhen: 'verification' },
    { text: '{qr}' },
    { text: 'Thank you for your purchase!', align: 'center' },
  ],
};

export const RECEIPT_TEMPLATES: readonly ReceiptTemplate[] = [RECEIPT_58];

/** Sample product for previews and test prints. */
export const SAMPLE_LABEL: LabelData = {
  name: 'Laptop Dell i7 16GB with bag',
  code: '986892',
  barcode: '2009868920004',
  brand: 'Dell',
  price: '187.49',
  oldPrice: '208.32',
  discount: '-10%',
};

/** Sample receipt for previews and test prints. */
export const SAMPLE_RECEIPT: ReceiptData = {
  businessName: 'SAMPLE STORE LTD',
  branchName: 'Main branch',
  address: '12 Example Street',
  city: 'Example City',
  fiscalNumber: '600123456',
  vatNumber: '330123456',
  posId: '1001',
  cashier: 'admin',
  receiptNo: 'SAL-000019',
  date: '08.12.2026, 07:40',
  items: [
    { code: '986892', name: 'Laptop Dell i7 with bag', qty: '1', unitPrice: '168.74', amount: '168.74', extraDiscount: '18.75', extraDiscountPercent: '10%' },
    { code: '000456', name: 'Whole wheat bread', qty: '2', unitPrice: '5.40', amount: '10.80' },
  ],
  totalBeforeDiscount: '198.29',
  discountValue: '18.75',
  total: '179.54',
  payments: [{ name: 'Cash', amount: '200.00' }],
  change: '20.46',
  taxLines: [
    { code: 'A', percent: '0%', amount: '0.00' },
    { code: 'D', percent: '8%', amount: '0.80' },
  ],
  verification: '9521675157458891',
  qrText: 'https://example.com/verify?v=9521675157458891',
};
