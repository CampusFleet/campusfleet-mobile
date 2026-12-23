/**
 * Offline queue of conductor attendance marks (Board / Absent from the manifest, seat map and offline scans).
 *
 * - A mark goes to POST /api/crew/attendance right away. When the phone is offline (or the server is down / busy)
 *   it is saved on the phone (src/lib/offline-store, one latest mark per rider) and shown as "Saved offline".
 * - The queue is replayed in order when the phone is back online or the app returns to the foreground
 *   (src/lib/sync.ts). Each mark carries `clientEventId` (server de-duplicates retries) and `recordedAt`
 *   (the server ignores a queued mark that is older than a newer live mark).
 * - One module-level store, so every crew screen shows the same queue.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";
import { AppState } from "react-native";
import { api, isApiError } from "@/api/client";
import { queryClient } from "@/api/query-client";
import { useAuth } from "@/lib/auth-context";
import { makeClientEventId } from "@/lib/format";
import { enqueueAttendance, loadOutbox } from "@/lib/offline-store";
import { flushAttendanceOutbox } from "@/lib/sync";
import type { PendingAttendanceEvent } from "@/lib/types";
import { crewKeys } from "./keys";

interface OutboxState {
  events: PendingAttendanceEvent[];
  syncing: boolean;
  /** Last replay result, e.g. "Sent 3 offline marks." or a seat conflict. */
  note: string | null;
}

let state: OutboxState = { events: [], syncing: false, note: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<OutboxState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
let loadedFor: string | null = null;

export async function flushOutbox(userId: string): Promise<void> {
  if (state.syncing) return;
  const queued = await loadOutbox(userId);
  if (queued.length === 0) {
    set({ events: [] });
    return;
  }
  set({ syncing: true });
  try {
    const r = await flushAttendanceOutbox(userId);
    const note = r.conflicts.length
      ? `Not saved: ${r.conflicts.join(" · ")}`
      : r.synced > 0
        ? `Sent ${r.synced} offline mark${r.synced === 1 ? "" : "s"}.`
        : r.lastError;
    set({ events: r.remaining, note });
    if (r.synced > 0 || r.conflicts.length) await queryClient.invalidateQueries({ queryKey: crewKeys.all });
  } finally {
    set({ syncing: false });
  }
}

export type MarkResult = { ok: true; queued: boolean } | { ok: false; error: string };

/**
 * Board or mark absent. Server rejections (seat taken, not your trip) come back as errors to show as-is;
 * no connection / server trouble queues the mark.
 */
export async function markAttendance(
  userId: string,
  input: { tripId: string; studentId: string; studentName: string; status: "BOARDED" | "ABSENT"; seat?: string; method?: "MANUAL_SELECT" | "SEAT_MAP_SELECT" }
): Promise<MarkResult> {
  const event: PendingAttendanceEvent = {
    clientEventId: makeClientEventId(),
    tripId: input.tripId,
    studentId: input.studentId,
    studentName: input.studentName,
    status: input.status,
    method: input.method ?? "MANUAL_SELECT",
    recordedAt: new Date().toISOString(),
    ...(input.seat ? { seat: input.seat } : {}),
  };
  try {
    await api.post("/api/crew/attendance", {
      tripId: event.tripId,
      studentId: event.studentId,
      status: event.status,
      method: event.method,
      clientEventId: event.clientEventId,
      recordedAt: event.recordedAt,
      ...(event.seat ? { seat: event.seat } : {}),
    });
    await queryClient.invalidateQueries({ queryKey: crewKeys.duty() });
    return { ok: true, queued: false };
  } catch (e) {
    const retryable = !isApiError(e) || e.offline || e.status >= 500 || e.status === 429;
    if (!retryable) return { ok: false, error: e.message };
    const events = await enqueueAttendance(userId, event);
    set({ events });
    return { ok: true, queued: true };
  }
}

/** The queue for the signed-in conductor; replays on reconnect and on app focus. */
export function useAttendanceOutbox() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const snap = useSyncExternalStore(subscribe, () => state, () => state);

  useEffect(() => {
    if (!userId) return;
    if (loadedFor !== userId) {
      loadedFor = userId;
      void loadOutbox(userId).then((events) => set({ events }));
    }
    void flushOutbox(userId);
    const offOnline = onlineManager.subscribe((online) => online && void flushOutbox(userId));
    const sub = AppState.addEventListener("change", (s) => s === "active" && void flushOutbox(userId));
    return () => {
      offOnline();
      sub.remove();
    };
  }, [userId]);

  const mark = useCallback(
    (input: Parameters<typeof markAttendance>[1]) =>
      userId ? markAttendance(userId, input) : Promise.resolve<MarkResult>({ ok: false, error: "Sign in again." }),
    [userId]
  );
  const sync = useCallback(() => (userId ? flushOutbox(userId) : Promise.resolve()), [userId]);
  const clearNote = useCallback(() => set({ note: null }), []);

  return { events: snap.events, syncing: snap.syncing, note: snap.note, mark, sync, clearNote };
}
