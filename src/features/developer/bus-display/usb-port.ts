/**
 * The door display setup's serial port on Android: a Web Serial shaped port (`SerialPortLike`, src/core/bus-display/
 * serial.ts) over the cf-usb-serial native module (USB OTG). It has exactly what esptool-js's Transport and the setup
 * flow use (node_modules/esptool-js/lib/webserial.js):
 *
 * - `open()` / `close()`; `open()` works again after `close()` (esptool-js reopens the port).
 * - `readable.getReader()` → `read()` / `releaseLock()` / `cancel()`, and `readable.locked`. Reading is one native
 *   read at a time (base64, up to READ_POLL_MS each, so `cancel()` and `close()` answer at once). Bytes that arrive for
 *   a reader that was cancelled are kept for the next reader, in order.
 * - `writable.getWriter()` → `write()` / `releaseLock()` / `close()`, and `writable.locked`.
 * - `setSignals()` (DTR before RTS), `getInfo()` and an in-place `setBaudRate()` (esptool-js then changes speed
 *   without closing the port).
 * - After the board is unplugged, `readable` and `writable` are null and a pending `read()` throws (code CLOSED).
 *
 * Also installs small `TextDecoder` and `atob` fallbacks when the JavaScript engine has none (esptool-js uses them).
 */
import type { SerialPortLike, SerialReadResult, SerialReaderLike, SerialWriterLike } from "@/core/bus-display/serial";
import { usbSerial, type UsbSerialDevice, type UsbSerialModule } from "../../../../modules/cf-usb-serial";
import { UNPLUGGED_TEXT } from "./logic";

/** Longest wait of one native read before the reader asks again. */
export const READ_POLL_MS = 250;
/** Most bytes one native read returns. */
export const READ_MAX_BYTES = 16 * 1024;

export type UsbPortError = Error & { code: string };

export function usbPortError(code: string, message: string): UsbPortError {
  return Object.assign(new Error(message), { code });
}

/** Native rejections (Expo CodedError) as plain Errors that keep the code: NOT_FOUND, NO_PERMISSION, CLOSED, … */
function fromNative(e: unknown): UsbPortError {
  const err = (e && typeof e === "object" ? e : {}) as { code?: unknown; message?: unknown };
  const code = typeof err.code === "string" && err.code ? err.code.replace(/^ERR_/, "") : "IO_ERROR";
  const message = typeof err.message === "string" && err.message ? err.message : "USB error.";
  return usbPortError(code, message);
}

// ─── Base64 (no Buffer in React Native) ────────────────────────────────────

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_INDEX: Int16Array = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < 64; i++) t[B64.charCodeAt(i)] = i;
  t["-".charCodeAt(0)] = 62; // base64url too
  t["_".charCodeAt(0)] = 63;
  return t;
})();

/** Standard base64 with padding. */
export function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  let line = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    line += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
    if (line.length >= 8192) {
      parts.push(line);
      line = "";
    }
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    line += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + "==";
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    line += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + "=";
  }
  parts.push(line);
  return parts.join("");
}

/** Standard or url-safe base64; padding, line breaks and spaces are skipped. Throws on any other character. */
export function base64ToBytes(text: string): Uint8Array {
  const out = new Uint8Array(Math.floor((text.length * 3) / 4) + 3);
  let o = 0;
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 61 /* = */ || c === 10 || c === 13 || c === 32 || c === 9) continue;
    const v = c < 128 ? B64_INDEX[c] : -1;
    if (v < 0) throw new TypeError("Not base64.");
    acc = ((acc << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
    }
  }
  return out.slice(0, o);
}

// ─── TextDecoder / atob fallbacks ──────────────────────────────────────────

/** UTF-8 to text; a broken sequence becomes U+FFFD (one per byte). */
export function decodeUtf8(bytes: Uint8Array): string {
  const cont = (i: number) => i < bytes.length && (bytes[i] & 0xc0) === 0x80;
  let out = "";
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i];
    let cp = 0xfffd;
    let n = 1;
    if (b < 0x80) {
      cp = b;
    } else if (b >= 0xc2 && b <= 0xdf && cont(i + 1)) {
      cp = ((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f);
      n = 2;
    } else if (b >= 0xe0 && b <= 0xef && cont(i + 1) && cont(i + 2)) {
      const v = ((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f);
      if (v >= 0x800 && (v < 0xd800 || v > 0xdfff)) [cp, n] = [v, 3];
    } else if (b >= 0xf0 && b <= 0xf4 && cont(i + 1) && cont(i + 2) && cont(i + 3)) {
      const v = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
      if (v >= 0x10000 && v <= 0x10ffff) [cp, n] = [v, 4];
    }
    out += String.fromCodePoint(cp);
    i += n;
  }
  return out;
}

/** Minimal UTF-8 `TextDecoder` (decode only; no streaming, no other encodings). */
export class Utf8TextDecoder {
  readonly encoding = "utf-8";
  readonly fatal = false;
  readonly ignoreBOM = false;
  constructor(label = "utf-8") {
    if (!/^\s*(utf-?8|unicode-1-1-utf-8)\s*$/i.test(label)) throw new RangeError(`The encoding "${label}" is not supported.`);
  }
  decode(input?: ArrayBuffer | ArrayBufferView): string {
    if (!input) return "";
    const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    return decodeUtf8(bytes);
  }
}

type Globals = { TextDecoder?: unknown; atob?: unknown };

/** esptool-js reads crash reports with TextDecoder and its flasher stub with atob; Hermes may lack either. */
export function installTextFallbacks(g: Globals = globalThis as unknown as Globals) {
  if (typeof g.TextDecoder !== "function") g.TextDecoder = Utf8TextDecoder;
  if (typeof g.atob !== "function") {
    g.atob = (data: string) => {
      const bytes = base64ToBytes(String(data));
      let s = "";
      for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      return s;
    };
  }
}

installTextFallbacks();

// ─── The port ──────────────────────────────────────────────────────────────

/** A SerialPortLike for one USB board, plus the in-place baud rate change esptool-js looks for. */
export interface UsbSerialPortLike extends SerialPortLike {
  readonly device: UsbSerialDevice;
  /** True after the board was unplugged (or its port failed) while open; open a new port after plugging it in. */
  readonly lost: boolean;
  setBaudRate(baudRate: number): Promise<void>;
}

class UsbReader implements SerialReaderLike {
  private stopped = false;
  private released = false;
  /** Ends the wait of the pending read (one at a time, so nothing piles up over thousands of reads). */
  private onHalt: (() => void) | null = null;

  constructor(
    private readonly port: UsbPort,
    private readonly session: number
  ) {}

  /** cancel(), releaseLock() or the port's close(): a pending read() resolves `{ done: true }`. */
  halt() {
    this.stopped = true;
    this.onHalt?.();
  }

  async read(): Promise<SerialReadResult> {
    if (this.released) throw new TypeError("This reader was released.");
    for (;;) {
      if (this.stopped || !this.port.isOpen(this.session)) return { done: true };
      // Bytes that came before the board was unplugged are still handed out first.
      const chunk = this.port.takeStashed();
      if (chunk) return { value: chunk, done: false };
      const lost = this.port.lostError(this.session);
      if (lost) throw lost;
      const halted = await new Promise<boolean>((resolve) => {
        this.onHalt = () => resolve(true);
        this.port.fill(this.session).then(
          () => resolve(false),
          () => resolve(false)
        );
      });
      this.onHalt = null;
      if (halted) return { done: true };
    }
  }

  releaseLock() {
    if (this.released) return;
    this.released = true;
    this.halt();
    this.port.unlockReader(this);
  }

  async cancel() {
    this.halt();
  }
}

class UsbWriter implements SerialWriterLike {
  private released = false;
  private closed = false;
  private last: Promise<void> = Promise.resolve();

  constructor(private readonly port: UsbPort) {}

  async write(chunk: Uint8Array): Promise<void> {
    if (this.released) throw new TypeError("This writer was released.");
    if (this.closed) throw new TypeError("This writer is closed.");
    const p = this.port.send(chunk);
    this.last = p.catch(() => {});
    return p;
  }

  releaseLock() {
    if (this.released) return;
    this.released = true;
    this.port.unlockWriter(this);
  }

  /** Waits for the writes already sent. The port stays open. */
  async close(): Promise<void> {
    this.closed = true;
    await this.last;
  }
}

class UsbPort implements UsbSerialPortLike {
  private handle: number | null = null;
  private opening = false;
  /** Bumped by every open() and close(): answers of an older session are dropped. */
  private session = 0;
  private stash: Uint8Array[] = [];
  private inflight: Promise<void> | null = null;
  private reader: UsbReader | null = null;
  private writer: UsbWriter | null = null;
  private lostErr: UsbPortError | null = null;
  private readonly readableSide: { readonly locked: boolean; getReader(): SerialReaderLike };
  private readonly writableSide: { readonly locked: boolean; getWriter(): SerialWriterLike };

  constructor(
    readonly device: UsbSerialDevice,
    private readonly native: UsbSerialModule
  ) {
    const port = this;
    this.readableSide = {
      get locked() {
        return port.reader !== null;
      },
      getReader() {
        if (port.reader) throw new TypeError("The port's readable stream is locked to a reader.");
        port.reader = new UsbReader(port, port.session);
        return port.reader;
      },
    };
    this.writableSide = {
      get locked() {
        return port.writer !== null;
      },
      getWriter() {
        if (port.writer) throw new TypeError("The port's writable stream is locked to a writer.");
        port.writer = new UsbWriter(port);
        return port.writer;
      },
    };
  }

  get lost() {
    return this.lostErr !== null;
  }

  get readable() {
    return this.handle !== null && !this.lostErr ? this.readableSide : null;
  }

  get writable() {
    return this.handle !== null && !this.lostErr ? this.writableSide : null;
  }

  getInfo() {
    return { usbVendorId: this.device.vendorId, usbProductId: this.device.productId };
  }

  /** 8N1 at `baudRate`. Other options (buffer size, parity, flow control) do not apply to the USB module. */
  async open(options: { baudRate: number }): Promise<void> {
    if (this.handle !== null || this.opening) throw usbPortError("INVALID_STATE", "The port is already open.");
    const baud = Math.round(Number(options?.baudRate));
    if (!Number.isFinite(baud) || baud <= 0) throw new TypeError("A baud rate is required.");
    this.opening = true;
    try {
      this.handle = await this.native.open(this.device.deviceId, baud);
    } catch (e) {
      throw fromNative(e);
    } finally {
      this.opening = false;
    }
    this.session++;
    this.stash = [];
    this.inflight = null;
    this.lostErr = null;
    this.reader = null;
    this.writer = null;
  }

  /** Lenient like the browser after a reset: closing a closed port does nothing. A reader still holding the lock ends. */
  async close(): Promise<void> {
    const handle = this.handle;
    if (handle === null) return;
    this.handle = null;
    this.session++;
    this.reader?.halt();
    this.reader = null;
    this.writer = null;
    this.stash = [];
    this.inflight = null;
    try {
      await this.native.close(handle);
    } catch {
      // Already closed (unplugged).
    }
  }

  async setSignals(signals: { dataTerminalReady?: boolean; requestToSend?: boolean; break?: boolean }): Promise<void> {
    const dtr = signals.dataTerminalReady === undefined ? null : Boolean(signals.dataTerminalReady);
    const rts = signals.requestToSend === undefined ? null : Boolean(signals.requestToSend);
    if (dtr === null && rts === null) return; // break is not used by the setup
    await this.call((h) => this.native.setSignals(h, dtr, rts));
  }

  async setBaudRate(baudRate: number): Promise<void> {
    const baud = Math.round(Number(baudRate));
    if (!Number.isFinite(baud) || baud <= 0) throw new TypeError("A baud rate is required.");
    await this.call((h) => this.native.setBaudRate(h, baud));
  }

  // ─── Used by the reader and writer ───

  isOpen(session: number) {
    return this.handle !== null && session === this.session;
  }

  lostError(session: number) {
    return session === this.session ? this.lostErr : null;
  }

  takeStashed(): Uint8Array | undefined {
    return this.stash.shift();
  }

  /** One native read at a time; resolves when it answered (bytes are in the stash) or the port was lost. */
  fill(session: number): Promise<void> {
    if (this.inflight) return this.inflight;
    const handle = this.handle;
    if (handle === null || session !== this.session) return Promise.resolve();
    const p: Promise<void> = this.native
      .read(handle, READ_MAX_BYTES, READ_POLL_MS)
      .then(
        (b64) => {
          if (b64 && session === this.session) this.stash.push(base64ToBytes(b64));
        },
        (e) => {
          // Our own close() bumped the session; anything else means the board is gone.
          if (session === this.session && this.handle === handle) this.markLost(handle, e);
        }
      )
      .finally(() => {
        if (this.inflight === p) this.inflight = null;
      });
    this.inflight = p;
    return p;
  }

  async send(chunk: Uint8Array): Promise<void> {
    if (!chunk.length) return;
    await this.call((h) => this.native.write(h, bytesToBase64(chunk)));
  }

  unlockReader(r: UsbReader) {
    if (this.reader === r) this.reader = null;
  }

  unlockWriter(w: UsbWriter) {
    if (this.writer === w) this.writer = null;
  }

  private async call(fn: (handle: number) => Promise<void>): Promise<void> {
    const handle = this.handle;
    if (handle === null) throw usbPortError("CLOSED", "The port is not open.");
    if (this.lostErr) throw this.lostErr;
    try {
      await fn(handle);
    } catch (e) {
      const err = fromNative(e);
      if (err.code === "CLOSED" && this.handle === handle) this.markLost(handle, e);
      throw err.code === "CLOSED" ? (this.lostErr ?? err) : err;
    }
  }

  private markLost(handle: number, e: unknown) {
    if (this.lostErr) return;
    const err = fromNative(e);
    this.lostErr = err.code === "CLOSED" ? usbPortError("CLOSED", UNPLUGGED_TEXT) : err;
    // A pending read() now throws this error, like Web Serial after the device is lost.
    // Frees the native side if it still holds the port (a reader thread that failed).
    void this.native.close(handle).catch(() => {});
  }
}

/**
 * The serial port of one USB board. Throws when this build has no USB module (iOS, or an app built before it).
 * Get the device from `listDevices()` and ask for permission first (connect.ts `connectBoard`).
 */
export function createUsbSerialPort(device: UsbSerialDevice, native: UsbSerialModule | null = usbSerial()): UsbSerialPortLike {
  if (!native) throw usbPortError("UNAVAILABLE", "This app cannot use USB boards on this phone.");
  return new UsbPort(device, native);
}
