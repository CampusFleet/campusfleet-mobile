/** Radar helpers (pure; tests in __tests__/phase-1-student-teacher-logic.test.ts). */
import { haversineKm } from "@/lib/format";
import type { Ride, RideLive } from "@/features/shared/schemas";

export const STALE_SECONDS = 180;
const FALLBACK_KMH = 22;

/** About how far and how long until the bus reaches the student's stop; null when unknown or already passed. */
export function etaToStop(live: RideLive | undefined, ride: Ride): { km: number; mins: number } | null {
  const bus = live?.bus && live.bus.ageSeconds <= STALE_SECONDS ? live.bus : null;
  const stops = [...ride.stops].sort((a, b) => a.order - b.order);
  const mine = stops.find((s) => s.id === ride.myStopId);
  const myIndex = mine ? stops.indexOf(mine) : -1;
  const passed = live?.currentStopIndex ?? -1;
  if (!bus || !mine || live?.boarded || (myIndex >= 0 && passed > myIndex)) return null;
  const km = haversineKm(bus.latitude, bus.longitude, mine.latitude, mine.longitude);
  const kmh = bus.speedKmh > 8 ? bus.speedKmh : FALLBACK_KMH;
  return { km, mins: Math.max(1, Math.round((km / kmh) * 60)) };
}

