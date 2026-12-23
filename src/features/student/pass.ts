/**
 * Bus pass helpers (pure; tests in __tests__/phase-1-student-teacher-pass.test.ts).
 *
 * - Colour check (web: lib/boarding/pass-colour-shared.ts): every second the pass takes one shade from the
 *   server's feed; every student and the conductor's Scan button show the same shade in the same second.
 *   The phone's clock offset is estimated from the request time. No feed for this second → null (neutral card).
 * - QR payload: exactly what the conductor's scanner verifies ({ type, studentId, window, sig }).
 * - Self-scan parser (web: StudentSelfScanner): rolling bus URI, JSON, URL with busId, or a plain bus number.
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

export interface BusQr {
  busId: string;
  seatId?: string;
  rollingPayload?: string;
  rollingToken?: string;
  rolling: boolean;
}

export function parseBusQr(raw: string): { ok: true; qr: BusQr } | { ok: false; error: string } {
  const trimmed = (raw || "").trim();
  if (!trimmed) return { ok: false, error: "This QR code is empty. Try again." };
  if (trimmed.toLowerCase().startsWith("cf://b/")) {
    const rest = trimmed.slice(trimmed.toLowerCase().indexOf("b/") + 2);
    const [path, query = ""] = rest.split("?");
    const busId = path.split("/").filter(Boolean)[0] || "";
    const k = new URLSearchParams(query).get("k") || "";
    if (!busId) return { ok: false, error: "This QR code could not be read. Scan the code on the bus screen." };
    return { ok: true, qr: { busId, rollingToken: k, rollingPayload: trimmed, rolling: true } };
  }
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const json = JSON.parse(trimmed) as Record<string, unknown>;
      const busId = String(json.busId ?? json.b ?? json.bus_id ?? json.bus ?? "");
      if (!busId) return { ok: false, error: "Could not find the bus in this QR code. Try again." };
      const seat = json.seatId ?? json.seat;
      const rolling = json.type === "ROLLING_BUS_QR" || Boolean(json.token || json.k);
      return {
        ok: true,
        qr: {
          busId,
          seatId: typeof seat === "string" ? seat : undefined,
          rolling,
          ...(rolling ? { rollingToken: String(json.token ?? json.k ?? ""), rollingPayload: trimmed } : {}),
        },
      };
    } catch {
      return { ok: false, error: "This QR code could not be read. Point the camera at the bus screen." };
    }
  }
  if (/busId=|bus_id=/i.test(trimmed)) {
    const m = trimmed.match(/(?:busId|bus_id)=([A-Za-z0-9]+)/i);
    return m ? { ok: true, qr: { busId: m[1], rolling: false } } : { ok: false, error: "Could not find the bus in this QR code. Try again." };
  }
  if (/^(bus[\s\-_]*)?\d+$/i.test(trimmed)) {
    return { ok: true, qr: { busId: trimmed.match(/\d+/)![0], rolling: false } };
  }
  return { ok: false, error: "This is not a bus QR code. Scan the code on the bus screen or door." };
}
