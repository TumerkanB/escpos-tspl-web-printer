import { describe, expect, it } from 'vitest';
import { parseReceiptJson, SAMPLE_RECEIPT_JSON } from './receipt-json';

describe('parseReceiptJson', () => {
  it('reads the sample receipt', () => {
    const receipt = parseReceiptJson(SAMPLE_RECEIPT_JSON);
    expect(receipt.businessName).toBe('SAMPLE STORE LTD');
    expect(receipt.items[0]?.name).toBe('Coffee');
    expect(receipt.payments[0]?.amount).toBe('12.50');
  });

  it('explains what is wrong', () => {
    expect(() => parseReceiptJson('{')).toThrow(/not valid JSON/);
    expect(() => parseReceiptJson('[]')).toThrow(/one object/);
    expect(() => parseReceiptJson('{"businessName":"A","total":12,"items":[],"payments":[]}')).toThrow(/total/);
    expect(() => parseReceiptJson('{"businessName":"A","total":"1","items":[{"code":"1"}],"payments":[]}')).toThrow(/name/);
  });
});
