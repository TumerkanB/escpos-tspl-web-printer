import { describe, expect, it } from 'vitest';
import { ThermalPrinter, DEFAULT_SETTINGS } from './printer';
import { STATUS_COMMANDS } from './status';
import type { UsbDevice, UsbTransferResult } from './usb';

/** A printer that records what it is sent and answers status requests from a queue. */
function fakePrinter(answers: number[] = []) {
  const written: number[][] = [];
  const device: UsbDevice = {
    vendorId: 0x28e9,
    productId: 0x0289,
    productName: 'Fake printer',
    opened: true,
    configuration: {
      interfaces: [
        {
          interfaceNumber: 0,
          claimed: true,
          alternates: [
            {
              interfaceClass: 7,
              endpoints: [
                { endpointNumber: 1, direction: 'out', type: 'bulk' },
                { endpointNumber: 1, direction: 'in', type: 'bulk' },
              ],
            },
          ],
        },
      ],
    },
    async open() {},
    async selectConfiguration() {},
    async claimInterface() {},
    async transferOut(_endpoint, data) {
      written.push([...data]);
      return { status: 'ok' };
    },
    async transferIn(): Promise<UsbTransferResult> {
      const byte = answers.shift();
      if (byte === undefined) return { status: 'stall' };
      return { status: 'ok', data: new DataView(new Uint8Array([byte]).buffer) };
    },
  };
  return { device, written };
}

describe('ThermalPrinter with a simulated USB printer', () => {
  it('sends raw bytes to the printer', async () => {
    const { device, written } = fakePrinter();
    const printer = new ThermalPrinter(DEFAULT_SETTINGS);
    printer.attachDevice(device);
    await printer.send(new Uint8Array([0x1b, 0x40]));
    expect(written).toEqual([[0x1b, 0x40]]);
  });

  it('refuses to print without a connected printer', async () => {
    const printer = new ThermalPrinter(DEFAULT_SETTINGS);
    await expect(printer.send(new Uint8Array([1]))).rejects.toThrow(/No printer is connected/);
  });

  it('reads the status by asking for each status byte in turn', async () => {
    const { device, written } = fakePrinter([0x12, 0x04, 0x00]); // online, cover open, no paper problem
    const printer = new ThermalPrinter(DEFAULT_SETTINGS);
    printer.attachDevice(device);
    const status = await printer.readStatus();
    expect(written).toEqual([[...STATUS_COMMANDS.printer], [...STATUS_COMMANDS.offline], [...STATUS_COMMANDS.paper]]);
    expect(status).toMatchObject({ responding: true, online: true, coverOpen: true, paperOut: false });
    expect(printer.lastStatus).toBe(status);
  });

  it('reports no answer when the printer stays silent', async () => {
    const { device } = fakePrinter([]);
    const printer = new ThermalPrinter(DEFAULT_SETTINGS);
    printer.attachDevice(device);
    const status = await printer.readStatus();
    expect(status.responding).toBe(false);
  });

  it('allows printing in dry run mode even without a connected USB device', () => {
    const printer = new ThermalPrinter(DEFAULT_SETTINGS);
    expect(printer.canPrint).toBe(false);
    printer.applySettings({ ...DEFAULT_SETTINGS, dryRun: true });
    expect(printer.canPrint).toBe(true);
  });
});
