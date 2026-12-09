/**
 * Barcodes: EAN-13 (retail products) and Code 128 (any text). Both are turned into modules: a
 * string of '1' (bar) and '0' (space), which is drawn as SVG or sent as a bitmap.
 */

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** Bar widths of each Code 128 symbol (107 symbols: 0-102 data, 103-105 start, 106 stop). */
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', // 00-09
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', // 10-19
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', // 20-29
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', // 30-39
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', // 40-49
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', // 50-59
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', // 60-69
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', // 70-79
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', // 80-89
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', // 90-99
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112', // 100-106
];

/** GS1 check digit for the first 12 digits. */
export function ean13Checksum(digits12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = Number(digits12[i] ?? 0);
    sum += i % 2 === 0 ? d : d * 3;
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * A valid 13-digit EAN from any input: 13 digits keep their first 12 and get a fresh check digit,
 * 12 digits get one, anything else is padded into the in-store "20" range.
 */
export function normalizeEan13(input: string | null | undefined, fallback = '100001'): string {
  const digits = (input ?? '').replace(/\D/g, '');
  const seed12 =
    digits.length === 13 || digits.length === 12
      ? digits.slice(0, 12)
      : `20${(digits || fallback.replace(/\D/g, '')).padStart(10, '0').slice(-10)}`;
  return `${seed12}${ean13Checksum(seed12)}`;
}

/** Check digit for the first 7 digits of an EAN-8. */
export function ean8Checksum(digits7: string): number {
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += Number(digits7[i] ?? 0) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10;
}

/** The 67 modules of an EAN-8 (guards included). */
export function ean8Modules(ean8: string): string {
  let out = '101';
  for (let i = 0; i < 4; i++) out += L[Number(ean8[i])];
  out += '01010';
  for (let i = 4; i < 8; i++) out += R[Number(ean8[i])];
  return out + '101';
}

export interface Barcode {
  readonly modules: string;
  /** The digits or text printed under the bars. */
  readonly text: string;
}

/**
 * The barcode for a product's barcode field. A number the product already has is printed exactly:
 * EAN-8, EAN-13 or UPC-A when its check digit is right, otherwise Code 128. Only a product with no
 * barcode gets an in-store EAN-13 made from its numeric code.
 */
export function productBarcode(barcode: string | undefined, code: string): Barcode {
  const raw = (barcode ?? '').trim();
  const code128 = (value: string): Barcode => ({ modules: code128Modules(value), text: value });
  const ean13 = (value: string): Barcode => ({
    modules: ean13Modules(value),
    text: `${value[0]} ${value.slice(1, 7)} ${value.slice(7)}`,
  });
  if (!raw) return /^\d*$/.test(code) ? ean13(normalizeEan13('', code || undefined)) : code128(code);
  if (/^\d{13}$/.test(raw)) return ean13Checksum(raw) === Number(raw[12]) ? ean13(raw) : code128(raw);
  if (/^\d{12}$/.test(raw)) {
    // UPC-A is an EAN-13 with a leading zero; 12 digits without a valid check digit still lack one.
    const upc = ean13Checksum(`0${raw}`) === Number(raw[11]);
    return ean13(upc ? `0${raw}` : normalizeEan13(raw));
  }
  if (/^\d{8}$/.test(raw) && ean8Checksum(raw) === Number(raw[7])) {
    return { modules: ean8Modules(raw), text: `${raw.slice(0, 4)} ${raw.slice(4)}` };
  }
  return code128(raw);
}

/** The 95 modules of an EAN-13 (guards included). */
export function ean13Modules(ean13: string): string {
  const parity = PARITY[Number(ean13[0])]!;
  let out = '101';
  for (let i = 0; i < 6; i++) {
    const digit = Number(ean13[i + 1]);
    out += parity[i] === 'L' ? L[digit] : G[digit];
  }
  out += '01010';
  for (let i = 0; i < 6; i++) out += R[Number(ean13[i + 7])];
  return out + '101';
}

/**
 * Code 128 (set B): any printable ASCII text, up to 48 characters. Quiet zones of 10 modules are
 * added on both sides.
 */
export function code128Modules(text: string): string {
  const value = (text || '').replace(/[^ -~]/g, '').slice(0, 48) || '0';
  const symbols: number[] = [104]; // start code B
  for (const ch of value) symbols.push(ch.charCodeAt(0) - 32);
  const checksum = symbols.reduce((sum, symbol, index) => sum + symbol * (index === 0 ? 1 : index), 0) % 103;
  symbols.push(checksum, 106); // check symbol and stop
  let modules = '0'.repeat(10);
  for (const symbol of symbols) {
    const widths = CODE128_PATTERNS[symbol]!;
    for (let i = 0; i < widths.length; i++) {
      modules += (i % 2 === 0 ? '1' : '0').repeat(Number(widths[i]));
    }
  }
  return modules + '0'.repeat(10);
}

/** Inline SVG of a module string, stretched to fill its box. */
export function barsSvg(modules: string): string {
  let rects = '';
  let i = 0;
  while (i < modules.length) {
    if (modules[i] !== '1') {
      i++;
      continue;
    }
    let run = 0;
    while (i + run < modules.length && modules[i + run] === '1') run++;
    rects += `<rect x="${i}" y="0" width="${run}" height="100"/>`;
    i += run;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${modules.length} 100" preserveAspectRatio="none" style="display:block;width:100%;height:100%;shape-rendering:crispEdges"><g fill="#000">${rects}</g></svg>`;
}

/** Inline SVG of an EAN-13 barcode. */
export function ean13Svg(ean13: string): string {
  return barsSvg(ean13Modules(ean13));
}
