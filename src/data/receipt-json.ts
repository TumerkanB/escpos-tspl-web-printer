import type { ReceiptData, ReceiptItem, ReceiptPayment } from '../render/receipts';

/** A receipt as JSON text, for printing an order from another system. */
export const SAMPLE_RECEIPT_JSON = `{
  "businessName": "SAMPLE STORE LTD",
  "total": "12.50",
  "items": [{ "code": "000123", "name": "Coffee", "qty": "2", "unitPrice": "6.25", "amount": "12.50" }],
  "payments": [{ "name": "Cash", "amount": "12.50" }]
}`;

/** Checks the required fields and returns the receipt. Throws with the first problem found. */
export function parseReceiptJson(text: string): ReceiptData {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('The text is not valid JSON.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The JSON must be one object.');
  const r = data as Record<string, unknown>;
  if (typeof r.businessName !== 'string') throw new Error('"businessName" must be text.');
  if (typeof r.total !== 'string') throw new Error('"total" must be text, e.g. "12.50".');
  if (!Array.isArray(r.items)) throw new Error('"items" must be a list.');
  if (!Array.isArray(r.payments)) throw new Error('"payments" must be a list.');
  for (const item of r.items as Array<Record<string, unknown>>) {
    for (const key of ['code', 'name', 'qty', 'unitPrice', 'amount']) {
      if (typeof item[key] !== 'string') throw new Error(`Every item needs "${key}" as text.`);
    }
  }
  for (const payment of r.payments as Array<Record<string, unknown>>) {
    if (typeof payment.name !== 'string' || typeof payment.amount !== 'string') {
      throw new Error('Every payment needs "name" and "amount" as text.');
    }
  }
  if (r.taxLines !== undefined) {
    if (!Array.isArray(r.taxLines)) throw new Error('"taxLines" must be a list.');
    for (const tax of r.taxLines as Array<Record<string, unknown>>) {
      if (!tax || typeof tax.code !== 'string' || typeof tax.percent !== 'string' || typeof tax.amount !== 'string') {
        throw new Error('Every tax line needs "code", "percent" and "amount" as text.');
      }
    }
  }
  const { items, payments, ...rest } = r;
  return {
    ...(rest as Partial<ReceiptData>),
    businessName: r.businessName,
    total: r.total,
    items: items as ReceiptItem[],
    payments: payments as ReceiptPayment[],
  };
}
