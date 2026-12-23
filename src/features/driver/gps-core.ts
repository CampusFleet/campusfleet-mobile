/**
 * Pure rules of the driver GPS broadcast (no Expo / React imports, unit-tested in __tests__/phase-2-crew-gps.test.ts).
 */

/** At most one ping every 5 s (the web console sends every 2.5 s; 5 s halves battery and data on a phone). */
export const SEND_EVERY_MS = 5_000;
/** Fixes kept on the phone while offline; older ones are dropped first. */
export const QUEUE_MAX = 60;
/** Queued fixes older than this are not worth sending (the live map only shows the last 3 minutes). */
export const QUEUE_MAX_AGE_MS = 15 * 60_000;
/** Within this distance of the next stop the trip moves on by itself (web DriverConsole ARRIVE_METERS). */
export const ARRIVE_METERS = 150;

export interface GpsFix {
  latitude: number;
  longitude: number;
  speedKmh: number;
  headingDeg: number;
  accuracy: number | null;
  /** ms since epoch, from the GPS reading. */
  at: number;
}

export interface GpsSession {
  tripId: string;
  busId: number;
  busNumber: string;
  driverName: string | null;
  /** Stops in order with coordinates, for arriving automatically with the screen off. */
  stops: { stopId: string; name: string; latitude: number | null; longitude: number | null }[];
  /** Index of the stop the bus is driving to (trip.currentStopIndex). */
  stopIndex: number;
  /** Last stop moved past automatically, so one arrival advances once. */
  lastAdvancedStopId: string | null;
}

export function fixFromLocation(loc: {
  coords: { latitude: number; longitude: number; speed?: number | null; heading?: number | null; accuracy?: number | null };
  timestamp: number;
}): GpsFix {
  const { coords } = loc;
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    speedKmh: coords.speed != null && coords.speed >= 0 ? Math.round(coords.speed * 3.6) : 0,
    headingDeg: coords.heading != null && Number.isFinite(coords.heading) && coords.heading >= 0 ? Math.round(coords.heading) : 0,
    accuracy: coords.accuracy != null && Number.isFinite(coords.accuracy) ? Math.round(coords.accuracy) : null,
    at: loc.timestamp || Date.now(),
  };
}

export function shouldSend(lastSentAt: number, fixAt: number, everyMs = SEND_EVERY_MS): boolean {
  return fixAt - lastSentAt >= everyMs;
}

/** Add a fix to the offline queue: in time order, nothing older than 15 min, at most QUEUE_MAX (newest kept). */
export function enqueueFix(queue: GpsFix[], fix: GpsFix, now = Date.now()): GpsFix[] {
  const next = [...queue, fix].filter((f) => now - f.at <= QUEUE_MAX_AGE_MS).sort((a, b) => a.at - b.at);
  // Keep at most one fix per 5 s window so a long tunnel does not fill the queue with near-duplicates.
  const thinned: GpsFix[] = [];
  for (const f of next) {
    const prev = thinned[thinned.length - 1];
    if (prev && f.at - prev.at < SEND_EVERY_MS) thinned[thinned.length - 1] = f;
    else thinned.push(f);
  }
  return thinned.slice(-QUEUE_MAX);
}

/** Body of POST /api/telematics/live (same fields as the web console's telematicsService). */
export function pingBody(session: GpsSession, fix: GpsFix) {
  const idx = Math.min(session.stopIndex, Math.max(0, session.stops.length - 1));
  return {
    busId: session.busId,
    busNumber: session.busNumber,
    tripId: session.tripId,
    ...(session.driverName ? { driverName: session.driverName } : {}),
    latitude: fix.latitude,
    longitude: fix.longitude,
    speedKmh: fix.speedKmh,
    headingDeg: fix.headingDeg,
    ...(fix.accuracy != null ? { accuracy: fix.accuracy } : {}),
    ...(session.stops[Math.max(0, idx - 1)] ? { currentStopId: session.stops[Math.max(0, idx - 1)].stopId } : {}),
    delayMinutes: 0,
    timestamp: new Date(fix.at).toISOString(),
    source: "driver_mobile_app",
  };
}

function meters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.latitude * Math.PI) / 180) * Math.cos((b.latitude * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/**
 * The stop index to move to when this fix is within 150 m of the next stop, else null. Never past the last stop,
 * never twice for the same stop (web DriverConsole rule).
 */
export function arrivalAdvance(session: GpsSession, fix: GpsFix): number | null {
  const idx = session.stopIndex;
  if (idx >= session.stops.length - 1) return null;
  const next = session.stops[idx];
  if (!next || next.latitude == null || next.longitude == null) return null;
  if (session.lastAdvancedStopId === next.stopId) return null;
  return meters(fix, { latitude: next.latitude, longitude: next.longitude }) <= ARRIVE_METERS ? idx + 1 : null;
}
