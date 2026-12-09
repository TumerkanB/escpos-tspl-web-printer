import { describe, expect, it } from 'vitest';
import { diagnosticsText } from './diagnostics';

describe('diagnosticsText', () => {
  it('lists the key facts and the last errors', () => {
    const text = diagnosticsText({
      appVersion: 'Thermelo 0.1.0',
      browser: 'Test browser',
      webUsb: true,
      connected: false,
      deviceName: null,
      settings: { paperMm: 58 },
      errors: [{ at: '2026-01-01T00:00:00.000Z', message: 'cover open' }],
    });
    expect(text).toContain('WebUSB available: yes');
    expect(text).toContain('Printer connected: no');
    expect(text).toContain('Printer name: none');
    expect(text).toContain('cover open');
  });

  it('says "none" when there are no errors', () => {
    const text = diagnosticsText({ appVersion: 'x', browser: 'x', webUsb: false, connected: true, deviceName: 'PT260', settings: {}, errors: [] });
    expect(text.endsWith('none')).toBe(true);
  });
});

import { logError, loadErrors, clearErrors } from './errorlog';

describe('error log', () => {
  it('keeps nothing when storage is unavailable (node tests)', () => {
    logError('x');
    expect(loadErrors()).toEqual([]);
    clearErrors();
  });
});
