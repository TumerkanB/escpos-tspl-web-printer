import type { ErrorEntry } from './errorlog';

export interface DiagnosticsInput {
  readonly appVersion: string;
  readonly browser: string;
  readonly webUsb: boolean;
  readonly connected: boolean;
  /** The product name reported by the printer. Never the serial number. */
  readonly deviceName: string | null;
  readonly settings: unknown;
  readonly errors: readonly ErrorEntry[];
}

/** Plain text for a support message. It holds settings and errors, never passwords or secrets. */
export function diagnosticsText(input: DiagnosticsInput): string {
  return [
    'Thermelo diagnostics',
    `App: ${input.appVersion}`,
    `Browser: ${input.browser}`,
    `WebUSB available: ${input.webUsb ? 'yes' : 'no'}`,
    `Printer connected: ${input.connected ? 'yes' : 'no'}`,
    `Printer name: ${input.deviceName ?? 'none'}`,
    '',
    'Settings:',
    JSON.stringify(input.settings, null, 2),
    '',
    'Last errors:',
    ...(input.errors.length > 0 ? input.errors.map((e) => `${e.at}  ${e.message}`) : ['none']),
  ].join('\n');
}
