import { describe, expect, it } from 'vitest';
import { formatPrice, parseCsv, rowsToLabels } from './table';

describe('CSV', () => {
  it('reads quoted cells and commas inside them', () => {
    expect(parseCsv('name,code\n"Coffee, espresso",1\n')).toEqual([
      ['name', 'code'],
      ['Coffee, espresso', '1'],
    ]);
  });

  it('uses semicolons when the first line has more of them', () => {
    expect(parseCsv('name;code\nCoffee;1')).toEqual([
      ['name', 'code'],
      ['Coffee', '1'],
    ]);
  });
});

describe('prices', () => {
  it.each([
    ['187.5', '187.50'],
    ['12', '12.00'],
    ['1,234.50', '1234.50'],
    ['1.234,50', '1234.50'],
    ['€ 9,90', '9.90'],
    ['', undefined],
    ['abc', undefined],
  ])('reads %s as %s', (input, expected) => {
    expect(formatPrice(input)).toBe(expected);
  });
});

describe('rows to labels', () => {
  const table = {
    headers: ['Name', 'Code', 'Price', 'Copies'],
    rows: [
      ['Coffee', '000123', '2,50', '3'],
      ['', '000124', '1', '1'],
      ['Water', '000125', '1,00', ''],
    ],
  };

  it('maps columns to fields and skips rows without a name', () => {
    const { labels, copies } = rowsToLabels(table, { name: 'Name', code: 'Code', price: 'Price', copies: 'Copies' });
    expect(labels).toHaveLength(2);
    expect(labels[0]).toMatchObject({ name: 'Coffee', code: '000123', price: '2.50' });
    expect(copies).toEqual([3, 1]);
  });
});
