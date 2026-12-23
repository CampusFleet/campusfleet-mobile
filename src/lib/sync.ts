import { apiFetch } from "./auth";
import { loadOutbox, removeOutboxEvents, updateOutboxError } from "./offline-store";
import type { PendingAttendanceEvent } from "./types";

export interface SyncResult {
  synced: number;
  remaining: PendingAttendanceEvent[];
  conflicts: string[];
  lastError: string | null;
}

export function isLikelyOfflineError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes("network request failed") ||
    msg.includes("failed to fetch") ||
    msg.includes("timeout") ||
    msg.includes("aborted") ||
    msg.includes("offline")
  );
}

let activeFlush: Promise<SyncResult> | null = null;

/**
 * Single-flight outbox flusher. Sends queued conductor attendance marks in order
 * using `clientEventId` + `recordedAt` so retries are idempotent and stale marks
 * never overwrite newer live server updates.
 */
export function flushAttendanceOutbox(userId: string): Promise<SyncResult> {
  if (activeFlush) return activeFlush;
  activeFlush = (async (): Promise<SyncResult> => {
    const queue = await loadOutbox(userId);
    if (queue.length === 0) {
      return { synced: 0, remaining: [], conflicts: [], lastError: null };
    }

    const doneIds: string[] = [];
    const conflicts: string[] = [];
    let lastError: string | null = null;

    const sorted = [...queue].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));

    for (const evt of sorted) {
      try {
        const res = await apiFetch("/api/crew/attendance", {
          method: "POST",
          body: JSON.stringify({
            tripId: evt.tripId,
            studentId: evt.studentId,
            status: evt.status,
            ...(evt.seat ? { seat: evt.seat } : {}),
            method: evt.method,
            clientEventId: evt.clientEventId,
            recordedAt: evt.recordedAt,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          doneIds.push(evt.clientEventId);
          continue;
        }

        // Permanent validation/authorization/seat-conflict rejections should not loop forever.
        if (res.status === 400 || res.status === 403 || res.status === 404 || res.status === 409) {
          doneIds.push(evt.clientEventId);
          conflicts.push(`${evt.studentName}: ${data.error || `Rejected (${res.status})`}`);
          continue;
        }

        const errMsg = typeof data.error === "string" && data.error ? data.error : `Server error (${res.status})`;
        lastError = errMsg;
        await updateOutboxError(userId, evt.clientEventId, errMsg);
        // Stop on auth/rate-limit/5xx so order is preserved.
        break;
      } catch (err) {
        lastError = isLikelyOfflineError(err)
          ? "Still offline — queued marks will sync when connected."
          : err instanceof Error
            ? err.message
            : "Could not sync queued marks.";
        await updateOutboxError(userId, evt.clientEventId, lastError);
        break;
      }
    }

    const remaining = await removeOutboxEvents(userId, doneIds);
    return {
      synced: doneIds.length - conflicts.length,
      remaining,
      conflicts,
      lastError,
    };
  })().finally(() => {
    activeFlush = null;
  });
  return activeFlush;
}
