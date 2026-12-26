/// <reference types="jest" />
/// <reference types="node" />
/**
 * esptool-js's own Transport (from esptool-js/bundle.js, the file the app bundles) over the app's USB port adapter:
 * connect, the read loop, SLIP packets both ways, the reset lines, an in-place baud change (no reopen), disconnect
 * (cancel + wait for unlock + close) and connecting again. This is the part of the flasher the adapter must satisfy;
 * the ROM bootloader itself is not simulated.
 */
import { createUsbSerialPort } from "@/features/developer/bus-display/usb-port";
import { loadEsptoolBundle } from "./helpers/esptool-bundle";
import { ESP_DEVICE, createFakeUsbSerial } from "./helpers/fake-usb-serial";

const slip = (payload: number[]) => {
  const out = [0xc0];
  for (const b of payload) out.push(...(b === 0xc0 ? [0xdb, 0xdc] : b === 0xdb ? [0xdb, 0xdd] : [b]));
  out.push(0xc0);
  return Uint8Array.from(out);
};

beforeAll(() => {
  // Transport.trace() logs "Serial port done" / "readLoop exited" with console.log.
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterAll(() => jest.restoreAllMocks());

describe("esptool-js Transport over the USB adapter", () => {
  it("runs a whole connect → read/write → baud change → disconnect → connect cycle", async () => {
    const { Transport } = loadEsptoolBundle();
    const written: Uint8Array[] = [];
    const usb = createFakeUsbSerial({ devices: [{ ...ESP_DEVICE, hasPermission: true }], onWrite: (b) => written.push(b) });
    const port = createUsbSerialPort(usb.devices[0], usb.native);
    const transport = new Transport(port, false);

    await transport.connect(115200);
    expect(usb.log.opens).toEqual([{ deviceId: ESP_DEVICE.deviceId, baudRate: 115200 }]);
    expect(transport.getInfo()).toBe("WebSerial VendorID 0x10c4 ProductID 0xea60");
    void transport.readLoop();

    // Reset sequence lines (ClassicReset uses setSignals(dtr, rts)).
    await transport.setSignals(false, true);
    await transport.setSignals(true, false);
    expect(usb.log.signals).toEqual([
      { dtr: false, rts: true },
      { dtr: true, rts: false },
    ]);

    // Host → board: one SLIP-framed write.
    await transport.write(Uint8Array.of(0x00, 0x08, 0xc0, 0xdb));
    expect(Array.from(written[0])).toEqual(Array.from(slip([0x00, 0x08, 0xc0, 0xdb])));

    // Board → host: a packet split over two USB transfers.
    const packet = slip([0x01, 0x08, 0x04, 0x00, 0xc0, 0x12]);
    usb.toHost(packet.subarray(0, 4));
    setTimeout(() => usb.toHost(packet.subarray(4)), 30);
    expect(Array.from(await transport.read(2000))).toEqual([0x01, 0x08, 0x04, 0x00, 0xc0, 0x12]);

    // The adapter has setBaudRate, so the speed changes without closing the port.
    const reopened = await transport.changeBaudrate(921600);
    expect(reopened).toBe(false);
    expect(usb.log.baudRates).toEqual([921600]);
    expect(usb.log.opens).toHaveLength(1);

    await transport.disconnect();
    expect(usb.openPorts()).toBe(0);
    expect(port.readable).toBeNull();

    // esptool-js reconnects at the ROM speed when the stub fails, and the setup reopens the port afterwards.
    await transport.connect(115200);
    void transport.readLoop();
    expect(usb.log.opens).toHaveLength(2);
    usb.toHost(slip([0x01, 0x02]));
    expect(Array.from(await transport.read(2000))).toEqual([0x01, 0x02]);
    await transport.disconnect();
    expect(usb.openPorts()).toBe(0);
  }, 30_000);

  it("stops the read loop when the board is unplugged", async () => {
    const { Transport } = loadEsptoolBundle();
    const usb = createFakeUsbSerial({ devices: [{ ...ESP_DEVICE, hasPermission: true }] });
    const port = createUsbSerialPort(usb.devices[0], usb.native);
    const transport = new Transport(port, false);
    await transport.connect(115200);
    const loop = transport.readLoop();
    usb.unplug();
    await loop; // ends instead of spinning
    await expect(transport.read(100)).rejects.toThrow();
    await transport.disconnect().catch(() => {});
  }, 30_000);
});
