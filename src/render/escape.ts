/** Escapes text for HTML and for XML (the printer's canvas is drawn from XML markup). */
export function esc(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Decimal separator for money and numbers: "." (default) or "," (decimal comma). */
let decimalComma = false;
export function setDecimalComma(value: boolean): void {
  decimalComma = value;
}
export function isDecimalComma(): boolean {
  return decimalComma;
}

/** Keys whose values are numbers, formatted with the decimal separator in use. */
const NUMERIC_KEYS = new Set(['price', 'oldPrice', 'total', 'amount', 'unitPrice', 'discountValue', 'totalBeforeDiscount', 'change', 'extraDiscount']);

/** A value as printed: numbers use the decimal separator in use. */
export function formatValue(key: string, value: string | number | null | undefined): string {
  const text = String(value ?? '');
  if (decimalComma && NUMERIC_KEYS.has(key) && /^-?\d+(\.\d+)?$/.test(text)) return text.replace('.', ',');
  return text;
}

/**
 * Replaces {tokens} with values. Everything is escaped, the template's own text included, so a
 * "&" or "<" typed into a design cannot break the markup. Unknown tokens become empty text.
 *
 * Calculated tokens: {price*1.18} multiplies, {price+1}, {price-1}, {price/2} calculate on the
 * numeric value and print with 2 decimals.
 */
export function fill(template: string, values: Readonly<Record<string, string | number | null | undefined>>): string {
  let out = '';
  let last = 0;
  const pattern = /\{([a-zA-Z0-9_]+)(?:([*+\-/])([0-9.]+))?\}/g;
  for (const match of template.matchAll(pattern)) {
    out += esc(template.slice(last, match.index));
    out += esc(resolveToken(match[1]!, match[2], match[3], values));
    last = match.index! + match[0].length;
  }
  return out + esc(template.slice(last));
}

function resolveToken(
  key: string,
  op: string | undefined,
  operand: string | undefined,
  values: Readonly<Record<string, string | number | null | undefined>>,
): string {
  const raw = values[key];
  if (!op || operand === undefined) return formatValue(key, raw);
  const a = Number(raw);
  const b = Number(operand);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return '';
  const result = op === '*' ? a * b : op === '+' ? a + b : op === '-' ? a - b : b === 0 ? NaN : a / b;
  return Number.isFinite(result) ? formatValue(key, result.toFixed(2)) : '';
}

/** The tokens used in a template, e.g. "{name} {price}" -> ["name", "price"]. */
export function tokensIn(template: string): string[] {
  return [...template.matchAll(/\{([a-zA-Z0-9_]+)/g)].map((m) => m[1]!);
}
