/** Pure commute helpers shared by students and teachers (tests in __tests__/phase-1-student-teacher-logic.test.ts). */
import { to12h } from "@/lib/format";
import type { Ride, RideLive } from "../schemas";

const FRESH_GPS_SECONDS = 180;
const jitter = (ms: number, spread: number, rand: () => number) => ms + Math.round(rand() * spread);

/** Same cadence as the web: live 15–18 s (radar 12–15 s), scheduled 45–60 s (radar 25–30 s), ended 5–6 min. */
export function rideLiveDelayMs(live: Pick<RideLive, "status" | "bus"> | null | undefined, variant: "commute" | "radar", rand: () => number = Math.random): number {
  const status = live?.status;
  if (status === "COMPLETED" || status === "CANCELLED" || status === "NO_RIDE") return jitter(300_000, 60_000, rand);
  const gpsLive = Boolean(live?.bus && live.bus.ageSeconds <= FRESH_GPS_SECONDS);
  if (status === "IN_PROGRESS" || gpsLive) return variant === "radar" ? jitter(12_000, 3_000, rand) : jitter(15_000, 3_000, rand);
  return variant === "radar" ? jitter(25_000, 5_000, rand) : jitter(45_000, 15_000, rand);
}

const shortDate = (d: string | null) => {
  if (!d) return null;
  try {
    return new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  } catch {
    return d;
  }
};

export function awayText(n: NonNullable<Ride["interCampusNotice"]>, teacher: boolean): string {
  const scopes = n.pausedScopes;
  const route = n.originCampusName && n.destinationCampusName ? `${n.originCampusName} → ${n.destinationCampusName}. ` : "";
  const paused = scopes.includes("FULL_DAY")
    ? "Your regular daily bus is paused today."
    : scopes.includes("HOME_TO_CAMPUS") && scopes.includes("CAMPUS_TO_HOME")
      ? "Your regular morning and evening buses are paused today."
      : scopes.includes("HOME_TO_CAMPUS")
        ? "Your regular morning pickup is paused today."
        : "Your regular evening bus home is paused today.";
  const ret = n.returnDate ? ` Returning ${shortDate(n.returnDate)}${n.returnDepartureTime ? ` at ${to12h(n.returnDepartureTime)}` : ""}.` : "";
  return `${route}${paused}${ret}${teacher ? "" : " Paused regular rides are never charged."}`;
}

