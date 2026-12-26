/**
 * Student "Link RFID card" (platform docs/DEVICE_SETUP_SPLIT.md, "Student self-link API"): response schemas, the
 * card's state machine and its words. Same rules and copy as the website's components/portal/RfidLinkCard.tsx.
 * No React Native imports (unit-tested). The student comes from the session; nothing here sends an id.
 */
import { z } from "zod";

export const RFID_LINK_URL = "/api/students/rfid-link";
export const RFID_LINK_POLL_MS = 2000;
/** The claim lives 120 s; after this grace past expiresAt with no server answer, the card shows "expired". */
export const LOCAL_EXPIRY_GRACE_MS = 15_000;

const busNumber = z.union([z.string(), z.number()]).transform((v) => String(v).trim());

const claimSchema = z
  .object({
    state: z.enum(["waiting", "linked", "expired", "failed"]),
    expiresAt: z.string(),
    reason: z.enum(["CARD_TAKEN", "ALREADY_HAS_CARD"]).optional().catch(undefined),
  })
  .nullable()
  .catch(null);

/** GET /api/students/rfid-link */
export const rfidLinkStatusSchema = z.union([
  z.object({ eligible: z.literal(true), busNumber: busNumber.refine((v) => v.length > 0), claim: claimSchema.optional().transform((c) => c ?? null) }),
  // Anything else (eligible false, or a body without a bus) hides the card.
  z.object({}).transform(() => ({ eligible: false as const })),
]);
export type RfidLinkStatusBody = z.infer<typeof rfidLinkStatusSchema>;

/** POST /api/students/rfid-link */
export const rfidLinkStartSchema = z.object({ ok: z.literal(true), busNumber, expiresAt: z.string() });

export type RfidLinkStatus = { ok: false } | ({ ok: true } & RfidLinkStatusBody);
export type RfidLinkStartError = "BUS_BUSY" | "RATE_LIMITED" | "NOT_ELIGIBLE" | "ERROR";

/** HTTP status of a refused POST → its code (409 BUS_BUSY, 429 RATE_LIMITED, 403 NOT_ELIGIBLE). */
export function startErrorCode(status: number | undefined): RfidLinkStartError {
  if (status === 409) return "BUS_BUSY";
  if (status === 429) return "RATE_LIMITED";
  if (status === 403) return "NOT_ELIGIBLE";
  return "ERROR";
}

export type RfidLinkNotice = "expired" | "CARD_TAKEN" | "ALREADY_HAS_CARD" | "BUS_BUSY" | "RATE_LIMITED" | "ERROR";

export type RfidLinkState =
  | { kind: "hidden" }
  | { kind: "idle"; busNumber: string; notice: RfidLinkNotice | null }
  | { kind: "waiting"; busNumber: string; expiresAt: string }
  | { kind: "linked"; busNumber: string };

export type RfidLinkEvent =
  | { type: "status"; status: RfidLinkStatus }
  | { type: "started"; busNumber: string; expiresAt: string }
  | { type: "startFailed"; code: RfidLinkStartError }
  | { type: "cancelled" }
  | { type: "timedOut" };

export const RFID_LINK_INITIAL: RfidLinkState = { kind: "hidden" };

const busOf = (s: RfidLinkState): string | null => (s.kind === "hidden" ? null : s.busNumber);

export function rfidLinkReducer(state: RfidLinkState, event: RfidLinkEvent): RfidLinkState {
  switch (event.type) {
    case "status": {
      const st = event.status;
      // A failed poll keeps what is on screen; a failed first load keeps the card hidden.
      if (!st.ok) return state;
      if (!st.eligible) {
        // Eligibility needs "no card yet": while waiting it turns false because the tap linked a card.
        if (state.kind === "waiting") return { kind: "linked", busNumber: state.busNumber };
        if (state.kind === "linked") return state;
        return { kind: "hidden" };
      }
      const { busNumber: bus, claim } = st;
      if (state.kind === "linked") return state;
      if (!claim) return state.kind === "idle" ? { ...state, busNumber: bus } : { kind: "idle", busNumber: bus, notice: null };
      switch (claim.state) {
        case "waiting":
          return { kind: "waiting", busNumber: bus, expiresAt: claim.expiresAt };
        case "linked":
          return { kind: "linked", busNumber: bus };
        case "expired":
          return { kind: "idle", busNumber: bus, notice: "expired" };
        case "failed":
          return { kind: "idle", busNumber: bus, notice: claim.reason ?? "ERROR" };
      }
      return state;
    }
    case "started":
      return { kind: "waiting", busNumber: event.busNumber, expiresAt: event.expiresAt };
    case "startFailed": {
      if (event.code === "NOT_ELIGIBLE") return { kind: "hidden" };
      const bus = busOf(state);
      return bus ? { kind: "idle", busNumber: bus, notice: event.code } : state;
    }
    case "cancelled":
      return state.kind === "waiting" ? { kind: "idle", busNumber: state.busNumber, notice: null } : state;
    case "timedOut":
      return state.kind === "waiting" ? { kind: "idle", busNumber: state.busNumber, notice: "expired" } : state;
  }
}

/** Seconds left in the claim, clamped to 0..120. */
export function secondsLeft(expiresAt: string, nowMs: number): number {
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end)) return 0;
  return Math.max(0, Math.min(120, Math.ceil((end - nowMs) / 1000)));
}

export const formatCountdown = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

export const RFID_LINK_TEXT = {
  title: "Link your RFID card",
  idle: (bus: string) => `RFID is on for Bus ${bus}. Link a new card to yourself.`,
  start: "Link RFID card",
  retry: "Try again",
  waiting: (bus: string) => `Tap your new card on Bus ${bus}'s reader now`,
  checking: "Checking for your tap…",
  cancel: "Cancel",
  linkedTitle: "Card linked",
  linked: "Card linked. Tap it on the reader when you board.",
  cancelFailed: "Could not cancel. Check your connection and try again.",
} as const;

export const RFID_LINK_NOTICE_TEXT: Record<RfidLinkNotice, string> = {
  expired: "No card was tapped. Try again.",
  CARD_TAKEN: "This card belongs to another student. Use a new card or ask your transport engineer.",
  ALREADY_HAS_CARD: "You already have an RFID card. Ask your transport engineer if you need to change it.",
  BUS_BUSY: "Another student is linking a card on this bus. Try again in 2 minutes.",
  RATE_LIMITED: "Too many tries. Try again in an hour.",
  ERROR: "Could not start linking. Check your connection and try again.",
};

export const RFID_LINK_NOTICE_TONE: Record<RfidLinkNotice, "warning" | "danger"> = {
  expired: "warning",
  CARD_TAKEN: "danger",
  ALREADY_HAS_CARD: "warning",
  BUS_BUSY: "warning",
  RATE_LIMITED: "warning",
  ERROR: "danger",
};
