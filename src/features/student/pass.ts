/**
 * Bus pass helpers (pure; tests in __tests__/phase-1-student-teacher-logic.test.ts and student-boarding.test.tsx).
 *
 * - Colour check (web: lib/boarding/pass-colour-shared.ts): every second the pass takes one shade from the
 *   server's feed; every student and the conductor's Scan button show the same shade in the same second.
 *   The phone's clock offset is estimated from the request time. No feed for this second → null (neutral card).
 * - QR payload: exactly what the conductor's scanner verifies ({ type, studentId, window, sig }).
 * - Self-scan parser (web: StudentSelfScanner): live rolling codes only (bus door screen, conductor, campus).
 *   The static door poster and seat stickers are retired.
 */

export const PASS_TEXT = "#111827";

export interface PassColourFeed {
  serverNow: number;
  from: number;
  colours: string[];
}

export function clockOffsetMs(serverNow: number, sentAt: number, receivedAt: number): number {
  return sentAt + (receivedAt - sentAt) / 2 - serverNow;
}

export function colourAt(feed: PassColourFeed | null | undefined, phoneNowMs: number, offsetMs: number): string | null {
  if (!feed) return null;
  const i = Math.floor((phoneNowMs - offsetMs) / 1000) - feed.from;
  return i >= 0 && i < feed.colours.length ? feed.colours[i] : null;
}

export function passQrValue(p: { type: string; studentId: string; window: number; sig: string }): string {
  return JSON.stringify({ type: p.type, studentId: p.studentId, window: p.window, sig: p.sig });
}

/** The server accepts the current minute window and one either side (PASS_WINDOW_SECONDS = 60, tolerance 1). */
export function passStillValid(window: number, nowMs: number, offsetMs = 0): boolean {
  return Math.abs(Math.floor((nowMs - offsetMs) / 60_000) - window) <= 1;
}

/**
 * A scanned check-in QR. `kind` is only a hint read from the shape (the server decides the kind by which key
 * verifies the token, never by `s`); `code` is sent to the server exactly as scanned.
 */
export type CheckInQr = { ok: true; code: string; kind: "door" | "crew" | "campus" } | { ok: false; reason: "RETIRED_CODE" | "INVALID_CODE" };

/** `t=1&k=AB` → { t: "1", k: "AB" }. Hand-rolled so it does not depend on the runtime's URLSearchParams. */
function queryParams(query: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of query.split("&")) {
    if (!part) continue;
    const i = part.indexOf("=");
    const key = i < 0 ? part : part.slice(0, i);
    const value = i < 0 ? "" : part.slice(i + 1);
    try {
      out[decodeURIComponent(key).toLowerCase()] = decodeURIComponent(value.replace(/\+/g, " "));
    } catch {
      out[key.toLowerCase()] = value;
    }
  }
  return out;
}

const ROLLING = /^cf:\/\/([bc])\/([^/?#\s]+)\/?\?([^#\s]*)$/i;

/**
 * Self-scan parser (web: StudentSelfScanner; rules in platform docs/BOARDING_LAYERS.md "Rolling codes"):
 * - `cf://b/<busId>?t=<block>&k=<token>`: bus door screen (ESP32); with `&s=c`: the conductor's (or driver's) phone.
 * - `cf://c/<campusId>?t=<block>&k=<token>`: the transport manager's campus QR.
 * - Retired static codes (door poster / seat sticker JSON `BUS_QR` / `SEAT_QR`, links with a busId, plain bus
 *   numbers) → RETIRED_CODE without calling the server. Anything else (also the student's own pass) → INVALID_CODE.
 */
export function parseBusQr(raw: string): CheckInQr {
  const code = (raw || "").trim();
  if (!code) return { ok: false, reason: "INVALID_CODE" };
  const rolling = ROLLING.exec(code);
  if (rolling) {
    const q = queryParams(rolling[3]);
    if (!/^\d+$/.test(q.t || "") || !q.k) return { ok: false, reason: "INVALID_CODE" };
    const kind = rolling[1].toLowerCase() === "c" ? "campus" : (q.s || "").toLowerCase() === "c" ? "crew" : "door";
    return { ok: true, code, kind };
  }
  if (/^cf:\/\//i.test(code)) return { ok: false, reason: "INVALID_CODE" };
  if (code.startsWith("{") && code.endsWith("}")) {
    let json: unknown = null;
    try {
      json = JSON.parse(code);
    } catch {
      return { ok: false, reason: "INVALID_CODE" };
    }
    if (!json || typeof json !== "object" || Array.isArray(json)) return { ok: false, reason: "INVALID_CODE" };
    const j = json as Record<string, unknown>;
    const type = String(j.type ?? "").toUpperCase();
    const namesBus = ["busId", "bus_id", "b", "bus", "seatId", "seat"].some((k) => j[k] != null && j[k] !== "");
    return type === "BUS_QR" || type === "SEAT_QR" || namesBus ? { ok: false, reason: "RETIRED_CODE" } : { ok: false, reason: "INVALID_CODE" };
  }
  if (/[?&#](busId|bus_id)=/i.test(code)) return { ok: false, reason: "RETIRED_CODE" };
  if (/^(bus[\s\-_]*)?\d+$/i.test(code)) return { ok: false, reason: "RETIRED_CODE" };
  return { ok: false, reason: "INVALID_CODE" };
}
