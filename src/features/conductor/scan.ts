/**
 * Offline side of the pass scanner (pure, unit-tested). Online, every pass is checked by the server
 * (POST /api/boarding/scan: HMAC signature, bus, class time, duplicates). Offline the signature cannot be
 * checked, so a code is only accepted when it points at a rider on this run's cached chart; the conductor then
 * checks the face against the photo and the boarding is saved as a manual mark for the queue. That is the same
 * thing the manifest's "Board" button allows, so offline scanning grants nothing extra.
 */
import type { Rider } from "@/features/crew/derive";

/** The student id (or booking id / typed code) a scanned or typed value refers to. */
export function scanTarget(raw: string): string {
  const v = raw.trim();
  if (v.startsWith("{")) {
    try {
      const p = JSON.parse(v) as Record<string, unknown>;
      const id = p.studentId ?? p.bookingId ?? p.id;
      return typeof id === "string" ? id : "";
    } catch {
      return "";
    }
  }
  if (/^https?:\/\//i.test(v) || v.includes("/verify/student")) {
    const m = v.match(/[?&](?:id|studentId|sid)=([^&#]+)/);
    return m ? decodeURIComponent(m[1]) : "";
  }
  return v;
}

export type OfflineMatch = { kind: "rider"; rider: Rider } | { kind: "boarded"; rider: Rider } | { kind: "unknown" };

export function matchOffline(raw: string, riders: Rider[]): OfflineMatch {
  const t = scanTarget(raw);
  if (!t) return { kind: "unknown" };
  const low = t.toLowerCase();
  const rider = riders.find(
    (r) => r.studentId === t || r.reservationId === t || (r.studentIdCode && r.studentIdCode.toLowerCase() === low)
  );
  if (!rider) return { kind: "unknown" };
  if (rider.isBoarded) return { kind: "boarded", rider };
  return { kind: "rider", rider };
}
