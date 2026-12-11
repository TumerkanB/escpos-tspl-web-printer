import { describe, expect, it } from 'vitest';
import { CHANNEL, MAX_QUEUED, MAX_REQUEST_CHARS, startBridge, validateRequest, type BridgeResult } from './bridge';
import { LABEL_TEMPLATES, RECEIPT_TEMPLATES } from '../data/defaults';
import { DEFAULT_SETTINGS, ThermalPrinter } from '../printing/printer';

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

describe('startBridge', () => {
  function runBridgeCase(
    opts: { origins: string[]; token: string | null; confirm?: (origin: string, type: string) => boolean; dryRun?: boolean },
    data: unknown,
    origin = 'https://pos.example.com',
  ): Promise<BridgeResult> {
    const win = new EventTarget();
    const prev = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = win;
    const printer = new ThermalPrinter({ ...DEFAULT_SETTINGS, dryRun: Boolean(opts.dryRun) });
    const stop = startBridge({
      printerFor: () => printer,
      labelTemplates: () => [...LABEL_TEMPLATES],
      receiptTemplates: () => [...RECEIPT_TEMPLATES],
      trustedOrigins: () => opts.origins,
      token: () => opts.token,
      confirm: opts.confirm,
    });
    return new Promise<BridgeResult>((resolve) => {
      const source = {
        postMessage(msg: BridgeResult) {
          stop();
          (globalThis as { window?: unknown }).window = prev;
          resolve(msg);
        },
      };
      const event = Object.assign(new Event('message'), { data, origin, source });
      win.dispatchEvent(event);
    });
  }

  it('rejects untrusted origins and wrong secrets', async () => {
    const untrusted = await runBridgeCase(
      { origins: ['https://allowed.example'], token: null },
      { channel: CHANNEL, id: '1', type: 'status' },
      'https://evil.example',
    );
    expect(untrusted).toMatchObject({ ok: false, error: expect.stringMatching(/not trusted/) });

    const badToken = await runBridgeCase(
      { origins: ['https://pos.example.com'], token: 'secret-123' },
      { channel: CHANNEL, id: '2', type: 'status', token: 'wrong' },
    );
    expect(badToken).toMatchObject({ ok: false, error: expect.stringMatching(/secret does not match/) });
  });

  it('answers status and enforces cashier confirmation and connection/dryRun rules', async () => {
    const status = await runBridgeCase(
      { origins: ['https://pos.example.com'], token: 'secret-123' },
      { channel: CHANNEL, id: '3', type: 'status', token: 'secret-123' },
    );
    expect(status).toEqual({ channel: CHANNEL, id: '3', type: 'result', ok: true, connected: false, deviceName: null });

    const declined = await runBridgeCase(
      { origins: ['https://pos.example.com'], token: null, confirm: () => false },
      { channel: CHANNEL, id: '4', type: 'print-receipt', receipt: { businessName: 'A', total: '1.00', items: [], payments: [] } },
    );
    expect(declined).toMatchObject({ ok: false, error: expect.stringMatching(/did not confirm/) });

    const disconnected = await runBridgeCase(
      { origins: ['https://pos.example.com'], token: null },
      { channel: CHANNEL, id: '5', type: 'print-receipt', receipt: { businessName: 'A', total: '1.00', items: [], payments: [] } },
    );
    expect(disconnected).toMatchObject({ ok: false, error: expect.stringMatching(/not connected/) });
  });
});
