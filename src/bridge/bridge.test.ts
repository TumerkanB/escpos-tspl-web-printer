import { describe, expect, it } from 'vitest';
import { MAX_QUEUED, MAX_REQUEST_CHARS, validateRequest } from './bridge';

describe('validateRequest', () => {
  it('accepts a status request', () => {
    expect(validateRequest({ id: '1', type: 'status' })).toBeNull();
  });

  it('rejects a missing or long id', () => {
    expect(validateRequest({ type: 'status' })).toMatch(/id/);
    expect(validateRequest({ id: 'x'.repeat(65), type: 'status' })).toMatch(/id/);
  });

  it('checks the receipt shape', () => {
    expect(validateRequest({ id: '1', type: 'print-receipt' })).toMatch(/receipt object/);
    expect(validateRequest({ id: '1', type: 'print-receipt', receipt: { businessName: 'A', total: 5, items: [], payments: [] } })).toMatch(/text/);
    expect(validateRequest({ id: '1', type: 'print-receipt', receipt: { businessName: 'A', total: '5', items: [], payments: [] } })).toBeNull();
  });

  it('checks labels, their count and copies', () => {
    expect(validateRequest({ id: '1', type: 'print-labels', labels: [] })).toMatch(/non-empty/);
    expect(validateRequest({ id: '1', type: 'print-labels', labels: [{ name: 'A' }] })).toMatch(/name and code/);
    expect(validateRequest({ id: '1', type: 'print-labels', labels: [{ name: 'A', code: '1' }], copies: 0 })).toMatch(/copies/);
    expect(validateRequest({ id: '1', type: 'print-labels', labels: [{ name: 'A', code: '1' }], copies: 2 })).toBeNull();
    const many = Array.from({ length: 501 }, () => ({ name: 'A', code: '1' }));
    expect(validateRequest({ id: '1', type: 'print-labels', labels: many })).toMatch(/500/);
  });

  it('refuses unknown types', () => {
    expect(validateRequest({ id: '1', type: 'format-disk' })).toMatch(/Unknown request type/);
  });

  it('exposes the size and queue limits', () => {
    expect(MAX_REQUEST_CHARS).toBeGreaterThan(10_000);
    expect(MAX_QUEUED).toBeGreaterThan(0);
  });
});
