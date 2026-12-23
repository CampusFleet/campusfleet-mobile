import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import type { PendingAttendanceEvent } from "./types";

const ROOT_DIR_NAME = "cf-offline-v1";

export interface CacheEnvelope<T> {
  data: T;
  savedAt: string;
}

function safeSegment(raw: string): string {
  const cleaned = (raw || "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
  return cleaned || "anonymous";
}

function rootDir(): Directory {
  return new Directory(Paths.document, ROOT_DIR_NAME);
}

function userDir(userId: string): Directory {
  return new Directory(rootDir(), safeSegment(userId));
}

function ensureDir(dir: Directory): void {
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
}

export async function readCache<T>(userId: string, name: string): Promise<CacheEnvelope<T> | null> {
  if (Platform.OS === "web" || !userId) return null;
  try {
    const file = new File(userDir(userId), `${safeSegment(name)}.json`);
    if (!file.exists) return null;
    const raw = await file.text();
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.savedAt !== "string" || !("data" in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function writeCache<T>(userId: string, name: string, data: T): Promise<string> {
  const savedAt = new Date().toISOString();
  if (Platform.OS === "web" || !userId) return savedAt;
  try {
    const dir = userDir(userId);
    ensureDir(dir);
    const file = new File(dir, `${safeSegment(name)}.json`);
    const envelope: CacheEnvelope<T> = { data, savedAt };
    file.write(JSON.stringify(envelope));
  } catch {
    // Non-fatal: UI still shows live data even if disk write fails.
  }
  return savedAt;
}

export async function clearUserOfflineData(userId: string): Promise<void> {
  if (Platform.OS === "web" || !userId) return;
  try {
    const dir = userDir(userId);
    if (dir.exists) dir.delete();
  } catch {
    // Best-effort cleanup
  }
}

export async function clearAllOfflineData(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const dir = rootDir();
    if (dir.exists) dir.delete();
  } catch {
    // Best-effort cleanup
  }
}

const OUTBOX_NAME = "attendance-outbox";

export async function loadOutbox(userId: string): Promise<PendingAttendanceEvent[]> {
  const env = await readCache<PendingAttendanceEvent[]>(userId, OUTBOX_NAME);
  return Array.isArray(env?.data) ? env.data : [];
}

async function saveOutbox(userId: string, events: PendingAttendanceEvent[]): Promise<void> {
  await writeCache(userId, OUTBOX_NAME, events);
}

/**
 * Queue an offline attendance tap. Keeps only the latest tap per (tripId, studentId)
 * so toggling Boarded -> Absent offline sends the final state once.
 */
export async function enqueueAttendance(
  userId: string,
  event: PendingAttendanceEvent
): Promise<PendingAttendanceEvent[]> {
  const current = await loadOutbox(userId);
  const filtered = current.filter(
    (item) => !(item.tripId === event.tripId && item.studentId === event.studentId)
  );
  const next = [...filtered, event];
  await saveOutbox(userId, next);
  return next;
}

export async function removeOutboxEvents(
  userId: string,
  clientEventIds: string[]
): Promise<PendingAttendanceEvent[]> {
  if (clientEventIds.length === 0) return loadOutbox(userId);
  const drop = new Set(clientEventIds);
  const current = await loadOutbox(userId);
  const next = current.filter((item) => !drop.has(item.clientEventId));
  await saveOutbox(userId, next);
  return next;
}

export async function updateOutboxError(
  userId: string,
  clientEventId: string,
  lastError: string
): Promise<PendingAttendanceEvent[]> {
  const current = await loadOutbox(userId);
  const next = current.map((item) =>
    item.clientEventId === clientEventId ? { ...item, lastError } : item
  );
  await saveOutbox(userId, next);
  return next;
}
