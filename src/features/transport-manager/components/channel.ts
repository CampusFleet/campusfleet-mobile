/** Recorder camera health words (web bus-monitor/channel-health.tsx). Colour is never the only signal. */
import type { Tone } from "@/components/ui";

export const CHANNEL_LABEL: Record<"LIVE" | "NO_SIGNAL" | "UNKNOWN", string> = { LIVE: "Signal", NO_SIGNAL: "No signal", UNKNOWN: "Not checked" };
export const CHANNEL_TONE: Record<"LIVE" | "NO_SIGNAL" | "UNKNOWN", Tone> = { LIVE: "green", NO_SIGNAL: "red", UNKNOWN: "neutral" };

/** "Checked 3 min ago" for the health report time. */
export function healthAgeText(at: string | null | undefined, nowMs = Date.now()): string {
  if (!at) return "Not checked yet";
  const min = Math.max(0, Math.round((nowMs - new Date(at).getTime()) / 60_000));
  return min < 1 ? "Checked just now" : `Checked ${min} min ago`;
}

/** "Offline · last online 2 h ago" from the recorder's last heartbeat. */
export function offlineText(lastHeartbeat: string | null | undefined, nowMs = Date.now()): string {
  if (!lastHeartbeat) return "Offline";
  const min = Math.max(0, Math.round((nowMs - new Date(lastHeartbeat).getTime()) / 60_000));
  const ago = min < 60 ? `${min} min` : min < 48 * 60 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} days`;
  return `Offline · last online ${ago} ago`;
}
