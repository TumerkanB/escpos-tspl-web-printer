import readXlsxFile from 'read-excel-file/browser';
import { ean13Checksum, ean8Checksum } from '../render/barcode';
import type { LabelData } from '../render/labels';

/** A table read from a spreadsheet or CSV file: the first row holds the column titles. */
export interface Table {
  readonly headers: string[];
  readonly rows: string[][];
}

/** Reads the first sheet of an .xlsx file, or a .csv file (comma or semicolon separated). */
export async function readTable(file: File): Promise<Table> {
  const name = file.name.toLowerCase();
  let grid: string[][];
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    grid = parseCsv((await file.text()).replace(/^\uFEFF/, ''));
  } else {
    const [first] = await readXlsxFile(file);
    grid = (first?.data ?? []).map((row) => row.map((cell) => (cell === null || cell === undefined ? '' : String(cell))));
  }
  const [headers = [], ...rows] = grid.filter((r) => r.some((c) => c.trim() !== ''));
  return { headers: headers.map((h) => h.trim()), rows };
}

/** CSV with quotes; comma, semicolon or tab separators (whichever the first line uses most). */
export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  // Whichever of comma, semicolon or tab the first line uses most.
  const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length - 1] as const);
  const delimiter = counts.reduce((best, c) => (c[1] > best[1] ? c : best), counts[0]!)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Which column holds which label field. Empty = not used. */
export interface ColumnMap {
  readonly name: string;
  readonly code: string;
  readonly barcode?: string;
  readonly brand?: string;
  readonly price?: string;
  readonly oldPrice?: string;
  readonly discount?: string;
  /** Column with the number of labels to print for the row. Optional. */
  readonly copies?: string;
  /** Column with shelf life in days; the label shows the expiry date (today + days). Optional. */
  readonly shelfDays?: string;
}

/** Keeps only the rows whose column has this value (for example one category). */
export interface RowFilter {
  readonly column: string;
  readonly value: string;
}

export interface RowIssue {
  /** 1-based row number, counting the first data row as 1. */
  readonly row: number;
  readonly message: string;
}

export interface RowsResult {
  readonly labels: LabelData[];
  readonly copies: number[];
  /** Rows left out, with the reason. */
  readonly issues: RowIssue[];
}

/** Problems that would print a wrong or unscannable label. Empty when the data is usable. */
export function validateLabel(data: LabelData): string[] {
  const problems: string[] = [];
  if (!data.name.trim()) problems.push('no name');
  if (data.barcode && !/^[\x20-\x7e]+$/.test(data.barcode)) problems.push('barcode has characters that cannot be printed');
  if (data.barcode && /^\d+$/.test(data.barcode) && data.barcode.length !== 12 && data.barcode.length !== 13 && data.barcode.length !== 8) {
    problems.push(`barcode "${data.barcode}" is not an EAN length (8, 12 or 13 digits)`);
  }
  const wrongCheckDigit =
    (/^\d{13}$/.test(data.barcode ?? '') && ean13Checksum(data.barcode!) !== Number(data.barcode![12])) ||
    (/^\d{8}$/.test(data.barcode ?? '') && ean8Checksum(data.barcode!) !== Number(data.barcode![7]));
  if (wrongCheckDigit) problems.push(`barcode "${data.barcode}" has a wrong check digit`);
  if (data.price !== undefined && data.price !== '' && !/^\d+(\.\d{2})?$/.test(data.price)) problems.push(`price "${data.price}" is not a number`);
  return problems;
}

/** Expiry date (dd.mm.yyyy) for a shelf life in days, counted from `from`. */
export function expiryDate(days: number, from: Date = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + Math.floor(days));
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

/** Labels for every row. Rows that cannot be printed are left out and listed in `issues`. */
export function rowsToLabels(
  table: Table,
  map: ColumnMap,
  defaultCopies = 1,
  filter?: RowFilter,
  today: Date = new Date(),
): RowsResult {
  const col = (title: string | undefined) => (title ? table.headers.indexOf(title) : -1);
  const at = (row: string[], index: number) => (index >= 0 ? (row[index] ?? '').trim() : '');
  const filterIndex = filter ? col(filter.column) : -1;
  const indexes = {
    name: col(map.name),
    code: col(map.code),
    barcode: col(map.barcode),
    brand: col(map.brand),
    price: col(map.price),
    oldPrice: col(map.oldPrice),
    discount: col(map.discount),
    copies: col(map.copies),
    shelfDays: col(map.shelfDays),
  };
  const labels: LabelData[] = [];
  const copies: number[] = [];
  const issues: RowIssue[] = [];
  table.rows.forEach((row, i) => {
    if (filter && filterIndex >= 0 && at(row, filterIndex) !== filter.value) return;
    const rowNo = i + 1;
    const days = Number(at(row, indexes.shelfDays));
    const data: LabelData = {
      name: at(row, indexes.name),
      code: at(row, indexes.code),
      barcode: at(row, indexes.barcode) || undefined,
      brand: at(row, indexes.brand) || undefined,
      price: formatPrice(at(row, indexes.price)),
      oldPrice: formatPrice(at(row, indexes.oldPrice)),
      discount: at(row, indexes.discount) || undefined,
      expiry: Number.isFinite(days) && days > 0 ? expiryDate(days, today) : undefined,
    };
    if (!data.name && !data.code) return; // an empty row
    const problems = validateLabel(data);
    if (problems.length > 0) {
      issues.push({ row: rowNo, message: problems.join('; ') });
      return;
    }
    labels.push(data);
    const n = Number(at(row, indexes.copies));
    copies.push(Number.isFinite(n) && n >= 1 ? Math.floor(n) : defaultCopies);
  });
  return { labels, copies, issues };
}

/** Numbers each label in order: start, start + step, … (for serial or asset labels). */
export function withSerials(labels: readonly LabelData[], start: number, step: number): LabelData[] {
  return labels.map((label, i) => ({ ...label, serial: String(start + i * step) }));
}

/**
 * The rows whose price changed between an old and a new file, matched by a key column, as labels
 * that show the old price. The filter and the copies column work as they do in rowsToLabels.
 */
export function priceChanges(
  previous: Table,
  current: Table,
  keyColumn: string,
  priceColumn: string,
  map: ColumnMap,
  defaultCopies = 1,
  filter?: RowFilter,
): RowsResult {
  const result: RowsResult = { labels: [], copies: [], issues: [] };
  const priceIndexOld = previous.headers.indexOf(priceColumn);
  const keyIndexOld = previous.headers.indexOf(keyColumn);
  const keyIndexNew = current.headers.indexOf(keyColumn);
  const priceIndexNew = current.headers.indexOf(priceColumn);
  if (keyIndexOld < 0 || keyIndexNew < 0 || priceIndexOld < 0 || priceIndexNew < 0) return result;
  const oldPrices = new Map<string, string>();
  for (const row of previous.rows) oldPrices.set((row[keyIndexOld] ?? '').trim(), formatPrice(row[priceIndexOld] ?? '') ?? '');
  current.rows.forEach((row, i) => {
    const key = (row[keyIndexNew] ?? '').trim();
    const before = oldPrices.get(key);
    if (!key || before === undefined || before === (formatPrice(row[priceIndexNew] ?? '') ?? '')) return;
    // One row at a time, so a skipped row can never shift another row's old price.
    const one = rowsToLabels({ headers: current.headers, rows: [row] }, map, defaultCopies, filter);
    for (const issue of one.issues) result.issues.push({ row: i + 1, message: issue.message });
    one.labels.forEach((label, j) => {
      result.labels.push({ ...label, oldPrice: before || undefined });
      result.copies.push(one.copies[j]!);
    });
  });
  return result;
}

/** "1.234,50" or "1,234.50" or "187.5" -> "187.50". Unparseable values become undefined. */
export function formatPrice(value: string): string | undefined {
  if (!/\d/.test(value)) return undefined;
  const cleaned = value.replace(/[^\d.,-]/g, '');
  const lastSep = Math.max(cleaned.lastIndexOf('.'), cleaned.lastIndexOf(','));
  let normalized = cleaned;
  if (lastSep >= 0) {
    const decimals = cleaned.length - lastSep - 1;
    const intPart = cleaned.slice(0, lastSep).replace(/[.,]/g, '');
    normalized = decimals === 3 ? cleaned.replace(/[.,]/g, '') : `${intPart}.${cleaned.slice(lastSep + 1)}`;
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n.toFixed(2) : undefined;
}
