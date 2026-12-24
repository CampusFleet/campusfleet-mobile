/**
 * Android system call notifications for bus calls (native module in ./android). Not on iOS, web or in tests:
 * every function is then a no-op, and iOS keeps the Time Sensitive ringing notification.
 */
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

type EventSubscription = { remove(): void };

interface CfCallNative {
  takePendingCall(): string | null;
  stopRinging(): void;
  release(): void;
  markHandled(tag: string): void;
  canUseFullScreenIntent(): boolean;
  manufacturer(): string;
  receivedRings(): string;
  hasAutostartScreen(): boolean;
  isIgnoringBatteryOptimizations(): boolean;
  openAutostart(): boolean;
  openBatteryExemption(): boolean;
  addListener(event: "onCall", listener: () => void): EventSubscription;
}

const native: CfCallNative | null = Platform.OS === "android" ? requireOptionalNativeModule<CfCallNative>("CfCall") : null;

export interface PendingCall {
  action: "full_screen" | "answer";
  tag: string;
  title: string;
  message: string;
  data: Record<string, unknown>;
}

export const nativeCallsAvailable = () => native != null;

export function takePendingCall(): PendingCall | null {
  const raw = native?.takePendingCall();
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    const p = JSON.parse(String(v.payload || "{}"));
    return {
      action: v.action === "answer" ? "answer" : "full_screen",
      tag: String(p.tag || ""),
      title: String(p.title || ""),
      message: String(p.message || ""),
      data: p.data && typeof p.data === "object" ? p.data : {},
    };
  } catch {
    return null;
  }
}

export const stopRinging = () => native?.stopRinging();
export const releaseCall = () => native?.release();
export const markCallHandled = (tag: string) => native?.markHandled(tag);
/** Android 14+: whether the user allowed full-screen notifications. null when unknown (no native module). */
export const canUseFullScreenIntent = (): boolean | null => (native ? native.canUseFullScreenIntent() : null);
export const onNativeCall = (listener: () => void): EventSubscription | null => native?.addListener("onCall", listener) ?? null;

/** Phone maker (lower case), e.g. "xiaomi". Empty off Android or without the native module. */
export const phoneMaker = (): string => native?.manufacturer() ?? "";
/** Phones whose maker blocks unknown apps from waking up (Xiaomi, Oppo, Realme, Vivo, Huawei, OnePlus, Asus…). */
export const needsAutostart = (): boolean => native?.hasAutostartScreen() ?? false;
/** null when unknown. */
export const batteryUnrestricted = (): boolean | null => (native ? native.isIgnoringBatteryOptimizations() : null);
export const openAutostartSettings = (): boolean => native?.openAutostart() ?? false;
export const openBatterySettings = (): boolean => native?.openBatteryExemption() ?? false;

/** Rings this phone received (native, recorded before anything else runs). null when unknown (iOS, no module). */
/** `background`: arrived while the app was not on screen or the phone was locked (APKs before it: unknown = true). */
export function receivedRings(): { tag: string; at: number; background: boolean }[] | null {
  if (!native) return null;
  try {
    return (JSON.parse(native.receivedRings()) as { tag: string; at?: number; bg?: boolean }[])
      .filter((r) => typeof r?.tag === "string")
      .map((r) => ({ tag: r.tag, at: Number(r.at) || 0, background: r.bg !== false }));
  } catch {
    return [];
  }
}
