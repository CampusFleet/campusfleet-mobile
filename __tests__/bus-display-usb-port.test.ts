/// <reference types="jest" />
/// <reference types="node" />
/**
 * The door display USB port adapter (src/features/developer/bus-display/usb-port.ts) over a fake cf-usb-serial
 * module: Web Serial reader/writer semantics, cancel, close and reopen, in-place baud rate, unplug, base64 and the
 * TextDecoder / atob fallbacks.
 */
import {
  READ_POLL_MS,
  Utf8TextDecoder,
  base64ToBytes,
  bytesToBase64,
  createUsbSerialPort,
  decodeUtf8,
  installTextFallbacks,
} from "@/features/developer/bus-display/usb-port";
import { UNPLUGGED_TEXT } from "@/features/developer/bus-display/logic";
import { ESP_DEVICE, createFakeUsbSerial } from "./helpers/fake-usb-serial";

const bytes = (...b: number[]) => Uint8Array.from(b);
const ascii = (s: string) => Uint8Array.from(Buffer.from(s, "latin1"));
const text = (b: Uint8Array | undefined) => Buffer.from(b ?? []).toString("latin1");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function setup(onWrite?: (b: Uint8Array) => void) {
  const usb = createFakeUsbSerial({ devices: [{ ...ESP_DEVICE, hasPermission: true }], onWrite });
  const port = createUsbSerialPort(usb.devices[0], usb.native);
  return { usb, port };
}

describe("base64 without Buffer", () => {
  it("matches Node's encoder for every length and byte value", () => {
    for (let n = 0; n < 70; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n * 11) & 0xff);
      expect(bytesToBase64(b)).toBe(Buffer.from(b).toString("base64"));
      expect(Array.from(base64ToBytes(Buffer.from(b).toString("base64")))).toEqual(Array.from(b));
    }
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(Array.from(base64ToBytes(bytesToBase64(all)))).toEqual(Array.from(all));
  });
  it("encodes long data in one string (16 KB flash blocks)", () => {
    const big = Uint8Array.from({ length: 20_000 }, (_, i) => (i * 7) & 0xff);
    expect(bytesToBase64(big)).toBe(Buffer.from(big).toString("base64"));
  });
  it("reads url-safe text, skips padding and line breaks, refuses anything else", () => {
    expect(Array.from(base64ToBytes("-_8"))).toEqual([0xfb, 0xff]);
    expect(text(base64ToBytes("aGVs\nbG8="))).toBe("hello");
    expect(() => base64ToBytes("ab$c")).toThrow(TypeError);
  });
});

describe("TextDecoder and atob fallbacks", () => {
  it("decodes UTF-8 like Node, with U+FFFD for broken bytes", () => {
    const s = "Guru Meditation Error: Core 0 panic'ed · बस 44 · 🚌";
    expect(decodeUtf8(Uint8Array.from(Buffer.from(s, "utf8")))).toBe(s);
    expect(decodeUtf8(bytes(0x41, 0xff, 0x42, 0xe2, 0x82))).toBe("A\uFFFDB\uFFFD\uFFFD");
    expect(new Utf8TextDecoder("utf-8").decode(Buffer.from("ok", "utf8"))).toBe("ok");
    expect(new Utf8TextDecoder().decode(new Uint8Array(Buffer.from("xyz")).buffer)).toBe("xyz");
    expect(() => new Utf8TextDecoder("latin1")).toThrow(RangeError);
  });
  it("installs only what the engine lacks", () => {
    const bare: { TextDecoder?: unknown; atob?: unknown } = {};
    installTextFallbacks(bare);
    expect(bare.TextDecoder).toBe(Utf8TextDecoder);
    expect((bare.atob as (s: string) => string)("aGk=")).toBe("hi");
    const own = { TextDecoder: class {}, atob: () => "native" };
    installTextFallbacks(own);
    expect(own.atob()).toBe("native");
    expect(own.TextDecoder).not.toBe(Utf8TextDecoder);
  });
});

describe("USB serial port adapter", () => {
  it("is closed until open(): no streams, and the info is the board's USB ids", async () => {
    const { usb, port } = setup();
    expect(port.readable).toBeNull();
    expect(port.writable).toBeNull();
    expect(port.getInfo()).toEqual({ usbVendorId: 0x10c4, usbProductId: 0xea60 });
    await port.open({ baudRate: 115200, bufferSize: 4096 } as never);
    expect(usb.log.opens).toEqual([{ deviceId: ESP_DEVICE.deviceId, baudRate: 115200 }]);
    expect(port.readable).not.toBeNull();
    await expect(port.open({ baudRate: 115200 })).rejects.toMatchObject({ code: "INVALID_STATE" });
    await port.close();
  });

  it("writes base64 to the module and reads what the board sends, in order", async () => {
    const seen: string[] = [];
    const { usb, port } = setup((b) => seen.push(text(b)));
    await port.open({ baudRate: 115200 });
    const w = port.writable!.getWriter();
    await w.write(ascii("CF1:hello\n"));
    w.releaseLock();
    expect(seen).toEqual(["CF1:hello\n"]);
    const r = port.readable!.getReader();
    usb.toHost("first ");
    expect(text((await r.read()).value)).toBe("first ");
    const pending = r.read();
    await sleep(20);
    usb.toHost("second");
    expect(await pending).toEqual({ value: ascii("second"), done: false });
    r.releaseLock();
    await port.close();
  });

  it("locks like a Web Serial stream: one reader and one writer at a time", async () => {
    const { port } = setup();
    await port.open({ baudRate: 115200 });
    const r = port.readable!.getReader();
    expect(port.readable!.locked).toBe(true);
    expect(() => port.readable!.getReader()).toThrow(TypeError);
    r.releaseLock();
    expect(port.readable!.locked).toBe(false);
    const w = port.writable!.getWriter();
    expect(port.writable!.locked).toBe(true);
    expect(() => port.writable!.getWriter()).toThrow(TypeError);
    await w.close();
    await expect(w.write(bytes(1))).rejects.toThrow(TypeError);
    w.releaseLock();
    expect(port.writable!.locked).toBe(false);
    await expect(r.read()).rejects.toThrow(TypeError); // released
    await port.close();
  });

  it("cancel() ends a pending read at once; bytes that come later go to the next reader, in order", async () => {
    const { usb, port } = setup();
    await port.open({ baudRate: 115200 });
    const r1 = port.readable!.getReader();
    const pending = r1.read();
    await sleep(10);
    const t0 = Date.now();
    await r1.cancel();
    expect(await pending).toEqual({ done: true });
    expect(Date.now() - t0).toBeLessThan(READ_POLL_MS);
    expect(await r1.read()).toEqual({ done: true });
    r1.releaseLock();
    usb.toHost("A");
    await sleep(10);
    usb.toHost("B");
    const r2 = port.readable!.getReader();
    let got = "";
    while (got.length < 2) got += text((await r2.read()).value);
    expect(got).toBe("AB");
    r2.releaseLock();
    await port.close();
  });

  it("waits quietly when nothing comes (one native read at a time)", async () => {
    const { usb, port } = setup();
    await port.open({ baudRate: 115200 });
    const r = port.readable!.getReader();
    const pending = r.read();
    await sleep(READ_POLL_MS * 2 + 60);
    expect(usb.log.reads).toBeGreaterThanOrEqual(2);
    expect(usb.log.reads).toBeLessThanOrEqual(4);
    usb.toHost("late");
    expect(text((await pending).value)).toBe("late");
    r.releaseLock();
    await port.close();
  });

  it("sets DTR and RTS, and changes the baud rate in place", async () => {
    const { usb, port } = setup();
    await port.open({ baudRate: 115200 });
    await port.setSignals({ dataTerminalReady: false, requestToSend: true });
    await port.setSignals({ requestToSend: false });
    await port.setSignals({ break: false });
    expect(usb.log.signals).toEqual([
      { dtr: false, rts: true },
      { dtr: null, rts: false },
    ]);
    await port.setBaudRate(921600);
    expect(usb.log.baudRates).toEqual([921600]);
    expect(usb.log.opens).toHaveLength(1);
    expect(usb.log.closes).toBe(0);
    await port.close();
  });

  it("close() ends the reader and frees the module; open() works again with a fresh buffer", async () => {
    const { usb, port } = setup();
    await port.open({ baudRate: 115200 });
    const r = port.readable!.getReader();
    const pending = r.read();
    await sleep(10);
    await port.close();
    expect(await pending).toEqual({ done: true });
    expect(port.readable).toBeNull();
    expect(usb.openPorts()).toBe(0);
    await port.close(); // closing twice is fine
    await expect(port.setSignals({ dataTerminalReady: true })).rejects.toMatchObject({ code: "CLOSED" });

    await port.open({ baudRate: 115200 });
    expect(usb.log.opens).toHaveLength(2);
    expect(await r.read()).toEqual({ done: true }); // a reader of the old session stays done
    const r2 = port.readable!.getReader();
    usb.toHost("after reopen");
    expect(text((await r2.read()).value)).toBe("after reopen");
    r2.releaseLock();
    await port.close();
  });

  it("an unplugged board: the pending read throws CLOSED, the streams are gone", async () => {
    const { usb, port } = setup();
    await port.open({ baudRate: 115200 });
    const r = port.readable!.getReader();
    usb.toHost("before");
    expect(text((await r.read()).value)).toBe("before");
    const pending = r.read();
    await sleep(10);
    usb.unplug();
    await expect(pending).rejects.toMatchObject({ code: "CLOSED", message: UNPLUGGED_TEXT });
    await expect(pending).rejects.toBeInstanceOf(Error);
    expect(port.lost).toBe(true);
    expect(port.readable).toBeNull();
    expect(port.writable).toBeNull();
    r.releaseLock();
    await port.close();
    await expect(port.open({ baudRate: 115200 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("keeps the module's error codes (permission, unplugged)", async () => {
    const usb = createFakeUsbSerial({ devices: [{ ...ESP_DEVICE, hasPermission: false }] });
    const port = createUsbSerialPort(usb.devices[0], usb.native);
    await expect(port.open({ baudRate: 115200 })).rejects.toMatchObject({ code: "NO_PERMISSION" });
    expect(() => createUsbSerialPort(ESP_DEVICE, null)).toThrow(/cannot use USB boards/);
  });
});
