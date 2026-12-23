/**
 * Did a bus call fail to reach this phone while it slept? (Student and teacher app.)
 * Server: rings sent to me that I never answered (GET /api/push/missed-rings). Phone: rings it actually received
 * (native, modules/cf-call). Sent ≥ 2 min ago, after tracking started on this install, and never received → the
 * phone blocked it. Only then the app asks for the one fix this phone needs (pure rule: `missedRings`).
 */
import * as SecureStore from "expo-secure-store";
import { api } from "@/api/client";
import { receivedRingTags } from "../../modules/cf-call";

const KEY_SINCE = "cf_ring_tracking_since";
const KEY_DISMISSED = "cf_missed_dismissed_at";
const GRACE_MS = 2 * 60_000;

export interface SentRing {
  tag: string;
  kind: string;
  at: string;
}

export function missedRings(sent: SentRing[], received: Set<string>, sinceMs: number, dismissedMs: number, now = Date.now()): SentRing[] {
  return sent.filter((r) => {
    const at = Date.parse(r.at);
    return Number.isFinite(at) && at >= sinceMs && at > dismissedMs && now - at >= GRACE_MS && !received.has(r.tag);
  });
}

async function trackingSince(): Promise<number> {
  const v = await SecureStore.getItemAsync(KEY_SINCE).catch(() => null);
  if (v && Number.isFinite(Number(v))) return Number(v);
  const now = Date.now();
  await SecureStore.setItemAsync(KEY_SINCE, String(now)).catch(() => {});
  return now;
}

/** Newest missed ring, or null (also null on iOS / without the native module: no false alarms). */
export async function findMissedRing(): Promise<SentRing | null> {
  const received = receivedRingTags();
  if (!received) return null;
  const [since, dismissed] = await Promise.all([trackingSince(), SecureStore.getItemAsync(KEY_DISMISSED).catch(() => null)]);
  try {
    const d = await api.get<{ rings: SentRing[] }>("/api/push/missed-rings");
    return missedRings(d.rings || [], received, since, Number(dismissed) || 0)[0] ?? null;
  } catch {
    return null;
  }
}

export const dismissMissedRings = () => SecureStore.setItemAsync(KEY_DISMISSED, String(Date.now())).catch(() => {});
