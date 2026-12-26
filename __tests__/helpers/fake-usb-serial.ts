/// <reference types="node" />
/**
 * In-memory stand-in for the cf-usb-serial native module (modules/cf-usb-serial): numbered handles, a receive buffer
 * per open port, read() that waits up to its timeout, CLOSED once closed or unplugged. The "board" side sees every
 * write and pushes its answers with `toHost()`. Base64 uses Node's Buffer, independent of the app's own helpers.
 */
import type { UsbSerialDevice, UsbSerialModule } from "../../modules/cf-usb-serial";

export interface FakeUsbOptions {
  devices?: UsbSerialDevice[];
  /** Bytes the host wrote, as the board receives them. */
  onWrite?: (bytes: Uint8Array) => void;
  /** Called on every open (the board can reset its own state). */
  onOpen?: (deviceId: number, baudRate: number) => void;
  /** Permission answer when the dialog is shown. */
  grant?: boolean;
}

const closedError = () => Object.assign(new Error("The board is not connected."), { code: "CLOSED" });

export const ESP_DEVICE: UsbSerialDevice = { deviceId: 1002, vendorId: 0x10c4, productId: 0xea60, name: "CP2102 USB to UART Bridge Controller", hasPermission: false };

export function createFakeUsbSerial(opts: FakeUsbOptions = {}) {
  const devices = (opts.devices ?? [ESP_DEVICE]).map((d) => ({ ...d }));
  const ports = new Map<number, { deviceId: number; rx: Buffer; waiters: (() => void)[]; closed: boolean }>();
  let next = 1;
  const log = {
    opens: [] as { deviceId: number; baudRate: number }[],
    closes: 0,
    baudRates: [] as number[],
    signals: [] as { dtr: boolean | null; rts: boolean | null }[],
    writes: [] as Uint8Array[],
    reads: 0,
  };
  const listeners = new Map<string, Set<(d: unknown) => void>>();
  const wakeAll = (p: { waiters: (() => void)[] }) => p.waiters.splice(0).forEach((w) => w());
  const port = (handle: number) => {
    const p = ports.get(handle);
    if (!p || p.closed) throw closedError();
    return p;
  };

  const native: UsbSerialModule = {
    async listDevices() {
      return devices.map((d) => ({ ...d }));
    },
    async requestPermission(deviceId) {
      const d = devices.find((x) => x.deviceId === deviceId);
      if (!d) throw Object.assign(new Error("The board is not connected."), { code: "NOT_FOUND" });
      if (!d.hasPermission && opts.grant !== false) d.hasPermission = true;
      return d.hasPermission;
    },
    async open(deviceId, baudRate) {
      const d = devices.find((x) => x.deviceId === deviceId);
      if (!d) throw Object.assign(new Error("The board is not connected."), { code: "NOT_FOUND" });
      if (!d.hasPermission) throw Object.assign(new Error("Not allowed."), { code: "NO_PERMISSION" });
      const handle = next++;
      ports.set(handle, { deviceId, rx: Buffer.alloc(0), waiters: [], closed: false });
      log.opens.push({ deviceId, baudRate });
      opts.onOpen?.(deviceId, baudRate);
      return handle;
    },
    async setBaudRate(handle, baudRate) {
      port(handle);
      log.baudRates.push(baudRate);
    },
    async setSignals(handle, dtr, rts) {
      port(handle);
      log.signals.push({ dtr, rts });
    },
    async write(handle, base64) {
      port(handle);
      const bytes = new Uint8Array(Buffer.from(base64, "base64"));
      log.writes.push(bytes);
      opts.onWrite?.(bytes);
    },
    async read(handle, maxBytes, timeoutMs) {
      log.reads++;
      const p = port(handle);
      if (!p.rx.length) {
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, timeoutMs);
          p.waiters.push(() => {
            clearTimeout(t);
            resolve();
          });
        });
      }
      if (p.closed && !p.rx.length) throw closedError();
      const out = p.rx.subarray(0, maxBytes);
      p.rx = p.rx.subarray(out.length);
      return out.length ? Buffer.from(out).toString("base64") : "";
    },
    async close(handle) {
      const p = ports.get(handle);
      if (!p) return;
      ports.delete(handle);
      p.closed = true;
      log.closes++;
      wakeAll(p);
    },
    addListener(event, listener) {
      const set = listeners.get(event) ?? new Set();
      set.add(listener as (d: unknown) => void);
      listeners.set(event, set);
      return { remove: () => set.delete(listener as (d: unknown) => void) };
    },
  };

  return {
    native,
    log,
    devices,
    /** Board → phone: bytes arrive on every open port of the board. */
    toHost(bytes: Uint8Array | string) {
      const b = typeof bytes === "string" ? Buffer.from(bytes, "latin1") : Buffer.from(bytes);
      for (const p of ports.values()) {
        if (p.closed) continue;
        p.rx = Buffer.concat([p.rx, b]);
        wakeAll(p);
      }
    },
    /** The cable is pulled: open ports are gone (pending reads reject with CLOSED), like the native detach handler. */
    unplug() {
      for (const [handle, p] of ports) {
        p.closed = true;
        ports.delete(handle);
        wakeAll(p);
      }
      devices.splice(0);
    },
    openPorts: () => ports.size,
  };
}
