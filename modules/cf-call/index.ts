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
