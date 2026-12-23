/**
 * Driver GPS broadcast with the screen off (CampusFleet Staff app).
 *
 * - The TaskManager task is defined at module scope (Expo requirement) and this module is imported by
 *   src/app/driver/_layout.tsx so it registers before any driver screen renders. When Android restarts the app in
 *   the background for a location update, this module loads with the route tree and the task is found.
 * - Start when the driver starts a trip, stop when it ends (`startDriverGps` / `stopDriverGps`). Android shows a
 *   foreground-service notification ("Sharing bus location") for as long as it runs; iOS shows the blue location pill.
 * - Pings go to POST /api/telematics/live (same API and fields as the web driver console), at most one per 5 s.
 *   Offline, fixes are queued on the phone (SQLite kv-store, max 60, last 15 min) and sent oldest first when the
 *   network is back, so the live position is always the newest one.
 * - Near the next stop (150 m) the trip moves on by itself (POST /api/crew/trip SET_STOP), also with the screen off.
 * - Session and queue live in SQLite so the task also works when the JS context was started only for the task.
 */
import { AppState } from "react-native";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import Storage from "expo-sqlite/kv-store";
import { api, isApiError } from "@/api/client";
import { queryClient } from "@/api/query-client";
import { crewKeys } from "@/features/crew/keys";
import { arrivalAdvance, enqueueFix, fixFromLocation, pingBody, shouldSend, type GpsFix, type GpsSession } from "./gps-core";

export const DRIVER_GPS_TASK = "cf-driver-gps-v1";
const SESSION_KEY = "cf-driver-gps-session-v1";
const QUEUE_KEY = "cf-driver-gps-queue-v1";

// ── Status for the UI (same JS context while the app is open) ──
export interface GpsStatus {
  sharing: boolean;
  lastFix: GpsFix | null;
  lastSentAt: number | null;
  queued: number;
  /** Plain words for the driver, e.g. "Offline. 4 positions waiting to send." */
  problem: string | null;
  /** Another device (bus GPS unit) is the bus's location source right now; pings are accepted but not used. */
  ignored: boolean;
}
let status: GpsStatus = { sharing: false, lastFix: null, lastSentAt: null, queued: 0, problem: null, ignored: false };
const listeners = new Set<() => void>();
function setStatus(patch: Partial<GpsStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l());
}
export const getGpsStatus = () => status;
export function subscribeGpsStatus(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

// ── Persisted session + queue ──
async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await Storage.getItemAsync(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
const writeJson = (key: string, v: unknown) => Storage.setItemAsync(key, JSON.stringify(v)).catch(() => {});

export const readGpsSession = () => readJson<GpsSession>(SESSION_KEY);
export async function updateGpsSession(patch: Partial<GpsSession>) {
  const s = await readGpsSession();
  if (s) await writeJson(SESSION_KEY, { ...s, ...patch });
}

let lastSentAt = 0;
let sending = false;

type SendResult = "sent" | "retry" | "drop" | "stop";
async function post(session: GpsSession, fix: GpsFix): Promise<SendResult> {
  try {
    const r = await api.post<{ ignored?: boolean }>("/api/telematics/live", pingBody(session, fix));
    setStatus({ ignored: Boolean(r?.ignored) });
    return "sent";
  } catch (e) {
    if (!isApiError(e) || e.offline || e.status >= 500 || e.status === 429 || e.status === 401) {
      setStatus({ problem: isApiError(e) && e.offline ? "No connection. Positions are saved and sent when the signal is back." : "The server did not take the position. Retrying." });
      return "retry";
    }
    if (e.status === 403) {
      setStatus({ problem: e.message });
      return "stop";
    }
    return "drop";
  }
}

/** Send queued fixes (oldest first), then the new one. Runs one at a time. */
async function deliver(session: GpsSession, fix: GpsFix | null) {
  if (sending) {
    if (fix) {
      const q = enqueueFix((await readJson<GpsFix[]>(QUEUE_KEY)) ?? [], fix);
      await writeJson(QUEUE_KEY, q);
      setStatus({ queued: q.length });
    }
    return;
  }
  sending = true;
  try {
    let queue = (await readJson<GpsFix[]>(QUEUE_KEY)) ?? [];
    if (fix) queue = enqueueFix(queue, fix);
    while (queue.length) {
      const r = await post(session, queue[0]);
      if (r === "retry") break;
      if (r === "stop") {
        queue = [];
        await writeJson(QUEUE_KEY, queue);
        await stopDriverGps();
        return;
      }
      if (r === "sent") {
        lastSentAt = Date.now();
        setStatus({ lastSentAt, problem: null });
      }
      queue = queue.slice(1);
    }
    await writeJson(QUEUE_KEY, queue);
    setStatus({ queued: queue.length });
  } finally {
    sending = false;
  }
}

async function maybeArrive(session: GpsSession, fix: GpsFix) {
  const nextIndex = arrivalAdvance(session, fix);
  if (nextIndex == null) return;
  const arrivedAt = session.stops[session.stopIndex];
  await writeJson(SESSION_KEY, { ...session, stopIndex: nextIndex, lastAdvancedStopId: arrivedAt.stopId });
  try {
    await api.post("/api/crew/trip", { tripId: session.tripId, action: "SET_STOP", stopIndex: nextIndex });
    void queryClient.invalidateQueries({ queryKey: crewKeys.duty() });
  } catch {
    // Not saved (offline or trip moved on): the driver can tap "Arrived at" on Duty.
    await writeJson(SESSION_KEY, { ...session, lastAdvancedStopId: arrivedAt.stopId });
  }
}

/** Handles one batch of locations from the OS (foreground or background). */
export async function handleLocations(locations: Location.LocationObject[]) {
  if (!locations?.length) return;
  const session = await readGpsSession();
  if (!session) return;
  const latest = locations.reduce((a, b) => (b.timestamp > a.timestamp ? b : a));
  const fix = fixFromLocation(latest);
  setStatus({ lastFix: fix, sharing: true });
  void maybeArrive(session, fix);
  if (!shouldSend(lastSentAt, fix.at)) return;
  lastSentAt = fix.at;
  await deliver(session, fix);
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(DRIVER_GPS_TASK, async ({ data, error }) => {
  if (error) {
    setStatus({ problem: "The phone stopped giving GPS. Check that location is on." });
    return;
  }
  await handleLocations(data?.locations ?? []);
});

// ── Permissions ──
export type GpsPermission = "granted-always" | "granted-foreground" | "undetermined" | "denied" | "services-off";

export async function gpsPermission(): Promise<GpsPermission> {
  try {
    if (!(await Location.hasServicesEnabledAsync())) return "services-off";
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== "granted") return fg.status === "undetermined" || fg.canAskAgain ? "undetermined" : "denied";
    const bg = await Location.getBackgroundPermissionsAsync().catch(() => null);
    return bg?.status === "granted" ? "granted-always" : "granted-foreground";
  } catch {
    return "denied";
  }
}

/** Ask while-in-use first, then "all the time" (Android 11+ opens Settings for that step; iOS may defer it). */
export async function requestGpsPermission(): Promise<GpsPermission> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") return fg.canAskAgain ? "undetermined" : "denied";
  const bg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
  return bg?.status === "granted" ? "granted-always" : "granted-foreground";
}

// ── Start / stop ──
export async function isDriverGpsRunning(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(DRIVER_GPS_TASK);
  } catch {
    return false;
  }
}

/**
 * Start sharing for this trip. Needs at least while-in-use location; must be called while the app is open
 * (Android only starts the foreground service from the foreground). Throws with a plain message on failure.
 */
export async function startDriverGps(session: GpsSession): Promise<void> {
  const perm = await gpsPermission();
  if (perm === "services-off") throw new Error("Location is turned off on this phone. Turn it on in Settings.");
  if (perm === "denied" || perm === "undetermined") throw new Error("Allow location so students can see the bus.");
  if (AppState.currentState !== "active") throw new Error("Open the app to start sharing the bus location.");
  const existing = await readGpsSession();
  await writeJson(SESSION_KEY, existing?.tripId === session.tripId ? { ...session, lastAdvancedStopId: existing.lastAdvancedStopId } : session);
  if (existing?.tripId !== session.tripId) await writeJson(QUEUE_KEY, []);
  if (await isDriverGpsRunning()) {
    setStatus({ sharing: true });
    return;
  }
  try {
    await Location.startLocationUpdatesAsync(DRIVER_GPS_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: 5_000,
      distanceInterval: 10,
      activityType: Location.ActivityType.AutomotiveNavigation,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: "Sharing bus location",
        notificationBody: `Bus ${session.busNumber}: students see the bus on the map until you end the trip.`,
        notificationColor: "#6d28d9",
        killServiceOnDestroy: false,
      },
    });
    setStatus({ sharing: true, problem: null });
  } catch (e) {
    setStatus({ sharing: false });
    throw new Error(e instanceof Error && e.message ? `Could not start GPS: ${e.message}` : "Could not start GPS.");
  }
}

/** Stop sharing (trip ended, signed out, or the server says this is not your bus). Sends what is queued first. */
export async function stopDriverGps(): Promise<void> {
  const session = await readGpsSession();
  if (session && !sending) await deliver(session, null).catch(() => {});
  try {
    if (await isDriverGpsRunning()) await Location.stopLocationUpdatesAsync(DRIVER_GPS_TASK);
  } catch {
    // already stopped
  }
  await Storage.removeItemAsync(SESSION_KEY).catch(() => false);
  await Storage.removeItemAsync(QUEUE_KEY).catch(() => false);
  lastSentAt = 0;
  setStatus({ sharing: false, queued: 0, problem: null, ignored: false });
}

/** Retry queued fixes now (network back). */
export async function flushGpsQueue() {
  const session = await readGpsSession();
  if (session) await deliver(session, null);
}
