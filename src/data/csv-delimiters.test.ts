import { describe, expect, it } from 'vitest';
import { parseCsv } from './table';

describe('parseCsv delimiters', () => {
  it('reads comma, semicolon and tab separated files', () => {
    expect(parseCsv('Name,Code\nTea,1')).toEqual([['Name', 'Code'], ['Tea', '1']]);
    expect(parseCsv('Name;Code\nTea;1')).toEqual([['Name', 'Code'], ['Tea', '1']]);
    expect(parseCsv('Name\tCode\nTea\t1')).toEqual([['Name', 'Code'], ['Tea', '1']]);
  });
});
