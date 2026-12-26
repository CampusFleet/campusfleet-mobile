/**
 * USB serial ports over USB OTG (native module in ./android, usb-serial-for-android). Android only: on iOS, the web
 * and in tests `usbSerial()` is null, `listDevices` resolves [] and `requestPermission` false.
 * Used through src/features/engineer/bus-display/usb-port.ts (the Web Serial shaped port for the door display setup).
 */
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

export interface UsbSerialDevice {
  /** Android's id for this plug-in (changes when the board is plugged in again). */
  deviceId: number;
  vendorId: number;
  productId: number;
  /** USB product name, "" when the board does not say. */
  name: string;
  hasPermission: boolean;
}

export type UsbDeviceEvent = Omit<UsbSerialDevice, "hasPermission">;
export type EventSubscription = { remove(): void };

/** The native module. Errors are Error objects with `code`: NOT_FOUND, NO_PERMISSION, UNSUPPORTED, OPEN_FAILED, CLOSED, TIMEOUT, IO_ERROR. */
export interface UsbSerialModule {
  /** ESP32 USB chips plugged in now (vendor ids 0x10C4, 0x1A86, 0x0403, 0x303A). */
  listDevices(): Promise<UsbSerialDevice[]>;
  /** Shows Android's USB permission dialog when needed; true when allowed. */
  requestPermission(deviceId: number): Promise<boolean>;
  /** 8N1 at `baudRate`; DTR and RTS are not changed. Resolves with a handle. */
  open(deviceId: number, baudRate: number): Promise<number>;
  setBaudRate(handle: number, baudRate: number): Promise<void>;
  /** null leaves a line as it is. DTR is set before RTS. */
  setSignals(handle: number, dtr: boolean | null, rts: boolean | null): Promise<void>;
  /** Base64 bytes. */
  write(handle: number, base64: string): Promise<void>;
  /** Up to `maxBytes` received bytes as base64, "" when nothing came within `timeoutMs`. Rejects with CLOSED once closed or unplugged. */
  read(handle: number, maxBytes: number, timeoutMs: number): Promise<string>;
  close(handle: number): Promise<void>;
  addListener(event: "onAttached" | "onDetached", listener: (device: UsbDeviceEvent) => void): EventSubscription;
}

const native: UsbSerialModule | null = Platform.OS === "android" ? requireOptionalNativeModule<UsbSerialModule>("CfUsbSerial") : null;

/** The native module, or null (iOS, web, tests, or an app build without it). */
export const usbSerial = (): UsbSerialModule | null => native;
export const usbSerialAvailable = (): boolean => native !== null;
export const listDevices = async (): Promise<UsbSerialDevice[]> => (native ? native.listDevices() : []);
export const requestPermission = async (deviceId: number): Promise<boolean> => (native ? native.requestPermission(deviceId) : false);
export const onAttached = (listener: (device: UsbDeviceEvent) => void): EventSubscription | null => native?.addListener("onAttached", listener) ?? null;
export const onDetached = (listener: (device: UsbDeviceEvent) => void): EventSubscription | null => native?.addListener("onDetached", listener) ?? null;
