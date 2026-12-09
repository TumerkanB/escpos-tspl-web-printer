/**
 * CSV text for a download. A cell that a spreadsheet would run as a formula (starting with = + - @)
 * gets a leading apostrophe; plain numbers such as -10% are left as they are.
 */
export function toCsv(rows: ReadonlyArray<ReadonlyArray<string>>): string {
  const cell = (value: string) => {
    const risky = /^[=+\-@\t\r]/.test(value) && !/^[+-]?\d+([.,]\d+)?%?$/.test(value);
    return `"${(risky ? `'${value}` : value).replace(/"/g, '""')}"`;
  };
  return rows.map((row) => row.map(cell).join(',')).join('\r\n');
}
