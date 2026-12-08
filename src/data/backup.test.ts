import { describe, expect, it } from 'vitest';
import { BACKUP_VERSION, parseBackup } from './backup';

const valid = {
  version: BACKUP_VERSION,
  exportedAt: '2026-01-01T00:00:00.000Z',
  settings: null,
  labelTemplates: [{ id: 'mine', elements: [] }],
  receiptTemplates: [{ id: 'r', header: [] }],
  trustedOrigins: ['https://pos.example.com'],
};

describe('backup files', () => {
  it('accepts a valid backup', () => {
    expect(parseBackup(JSON.stringify(valid)).trustedOrigins).toEqual(['https://pos.example.com']);
  });

  it('rejects text that is not JSON', () => {
    expect(() => parseBackup('not json')).toThrow(/not valid JSON/);
  });

  it('rejects another version', () => {
    expect(() => parseBackup(JSON.stringify({ ...valid, version: 99 }))).toThrow(/Unsupported backup version/);
  });

  it('rejects a malformed design', () => {
    expect(() => parseBackup(JSON.stringify({ ...valid, labelTemplates: [{ id: 'x' }] }))).toThrow(/label design/);
  });
});
