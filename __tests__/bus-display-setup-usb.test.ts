/// <reference types="jest" />
/// <reference types="node" />
/**
 * The door display setup end to end on the phone's side: runDisplaySetup and checkDisplayOverUsb (src/core/bus-display,
 * shared with the website) through the app's USB port adapter, a fake cf-usb-serial module and a simulated board,
 * against a server with the platform's crypto. No firmware install here (the board already runs the release).
 */
import { checkDisplayOverUsb, runDisplaySetup } from "@/core/bus-display/setup-flow";
import { UNPLUGGED_TEXT, setupFailureText } from "@/features/developer/bus-display/logic";
import { createUsbSerialPort } from "@/features/developer/bus-display/usb-port";
import { fakeSetupServer, sealKeyPair } from "./helpers/bus-display-server";
import { createFakeDisplayBoard } from "./helpers/fake-display-board";
import { ESP_DEVICE, createFakeUsbSerial } from "./helpers/fake-usb-serial";

const secret = Buffer.from("jest-app-bus-display-secret-0000000000000", "utf8");
const sealPk = sealKeyPair(secret).pk;
const firmware = { version: "1.0.0", chip: "ESP32" as const, files: [], notesUrl: "" };

/** Board ↔ fake USB module ↔ adapter. */
function rig(board: ReturnType<typeof createFakeDisplayBoard>, opts: { unplugOnWrite?: number } = {}) {
  let writes = 0;
  const usb = createFakeUsbSerial({
    devices: [{ ...ESP_DEVICE, hasPermission: true }],
    onWrite: (b) => {
      writes++;
      if (opts.unplugOnWrite && writes === opts.unplugOnWrite) {
        // The cable is pulled before these bytes leave the phone: the module answers CLOSED.
        usb.unplug();
        throw Object.assign(new Error("The board is not connected."), { code: "CLOSED" });
      }
      board.receive(b);
    },
  });
  board.connect((b) => usb.toHost(b));
  const port = createUsbSerialPort(usb.devices[0], usb.native);
  return { usb, port };
}

// link.ts close() races its read loop against a 1.5 s timer that it does not clear: let the last one run out.
afterAll(() => new Promise((r) => setTimeout(r, 1600)));

describe("door display setup over the USB adapter", () => {
  it("sends the sealed key, confirms the proof and checks the code; the port is closed afterwards", async () => {
    const board = createFakeDisplayBoard({ serverSealPublicKey: sealPk, noise: true, clockOffsetMs: 90_000 });
    const { usb, port } = rig(board);
    const api = fakeSetupServer(secret);
    const steps: string[] = [];
    const logs: string[] = [];
    const r = await runDisplaySetup({ port, busId: 41, firmware, api, onStep: (s) => steps.push(s), onLog: (l) => logs.push(l) });
    expect(r).toMatchObject({ busNumber: 44, keyVersion: 1, installedFirmware: false, replacedOldDisplay: false, deviceId: "24:6F:28:AA:BB:CC", firmwareVersion: "1.0.0" });
    expect(Math.abs(r.clockOffsetMs!)).toBeLessThan(1500); // the board's clock was 90 s off before the setup
    expect(steps).toEqual(["connect", "key", "check", "done"]);
    expect(board.state.bus).toMatchObject({ busId: 41, keyVersion: 1, busNumber: "44" });
    expect(logs).toContain("I (812) cf_app: hello from the boot log");
    expect(usb.log.opens).toEqual([{ deviceId: ESP_DEVICE.deviceId, baudRate: 115200 }]);
    expect(usb.openPorts()).toBe(0);
    expect(port.readable).toBeNull();
    // DTR / RTS are never touched without a firmware install (they reset the board).
    expect(usb.log.signals).toEqual([]);
  }, 30_000);

  it("reopens the same port to check it over USB, and a second setup replaces the first key", async () => {
    const board = createFakeDisplayBoard({ serverSealPublicKey: sealPk });
    const { usb, port } = rig(board);
    const api = fakeSetupServer(secret);
    await runDisplaySetup({ port, busId: 41, firmware, api });
    const usbCheck = await checkDisplayOverUsb({ port, api });
    expect(usbCheck).toMatchObject({ success: true, busNumber: 44 });
    expect(usbCheck.info?.busId).toBe(41);
    const oldKey = board.state.bus!.keyHex;
    const again = await runDisplaySetup({ port, busId: 41, firmware, api });
    expect(again).toMatchObject({ keyVersion: 2, replacedOldDisplay: true });
    expect(board.state.bus!.keyHex).not.toBe(oldKey);
    expect(usb.log.opens).toHaveLength(3);
    expect(usb.openPorts()).toBe(0);
  }, 30_000);

  it("refuses an envelope that was not sealed by this server", async () => {
    const other = sealKeyPair(Buffer.from("another-server-secret-00000000000000000", "utf8")).pk;
    const board = createFakeDisplayBoard({ serverSealPublicKey: other });
    const { port } = rig(board);
    await expect(runDisplaySetup({ port, busId: 41, firmware, api: fakeSetupServer(secret) })).rejects.toMatchObject({ code: "SEAL_REFUSED" });
    expect(board.state.bus).toBeNull();
  }, 30_000);

  it("stops before asking the server when the clock module is missing", async () => {
    const board = createFakeDisplayBoard({ serverSealPublicKey: sealPk, clockFound: false });
    const { port } = rig(board);
    const api = fakeSetupServer(secret);
    await expect(runDisplaySetup({ port, busId: 41, firmware, api })).rejects.toMatchObject({ code: "CLOCK_MISSING" });
    expect(api.setups.size).toBe(0);
  }, 30_000);

  it("a board unplugged during the setup ends it with the unplug message", async () => {
    const board = createFakeDisplayBoard({ serverSealPublicKey: sealPk });
    const { port } = rig(board, { unplugOnWrite: 1 });
    const api = fakeSetupServer(secret);
    const err = await runDisplaySetup({ port, busId: 41, firmware, api }).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(setupFailureText(err)).toBe(UNPLUGGED_TEXT);
    expect(port.lost).toBe(true);
  }, 30_000);
});
