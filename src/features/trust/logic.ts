/**
 * Student trust words and rules (pure). Same limits as platform `src/lib/trust/settings.ts`; spec
 * platform docs/STUDENT_TRUST.md.
 */
import type { Tone } from "@/components/ui";
import { tapClock } from "@/lib/format";
import { DEFAULT_TRUST_SETTINGS, TRUST_KINDS, TRUST_LIMITS, type ReviewStatus, type TrustBand, type TrustKind, type TrustSettings, type TrustStudentRow } from "./schemas";

/** Roles that see the trust screens. Super admin reads only; students and crew never. */
export const TRUST_VIEW_ROLES = ["transport_manager", "transport_admin", "super_admin"] as const;
export const TRUST_REVIEW_ROLES = ["transport_manager", "transport_admin"] as const;
export const canViewTrust = (role: string | null | undefined) => (TRUST_VIEW_ROLES as readonly string[]).includes(role ?? "");
export const canReviewTrust = (role: string | null | undefined) => (TRUST_REVIEW_ROLES as readonly string[]).includes(role ?? "");
export const canEditTrustSettings = (role: string | null | undefined) => role === "transport_admin";

export const TRUST_COPY = {
  title: "Student trust",
  subtitle: "Students whose boarding caused lock incidents, lowest score first. Call the ones in Contact.",
  empty: "No student has an incident in this period.",
  emptyFiltered: "Nobody matches this filter.",
  noAccess: "Only the transport manager or transport admin can see this.",
  contacted: "Contacted",
  excused: "Excused",
  confirmed: "Confirmed",
  notePlaceholder: "What the student said",
  save: "Save",
  cancel: "Cancel",
  history: "Incident history",
  noHistory: "No incidents in this period.",
  settingsTitle: "Student trust score",
  settingsHint: "Each incident lowers the score from 100. Points apply to new incidents; the period applies at once.",
  reset: "Reset to defaults",
  saved: "Trust score settings saved.",
} as const;

export const BAND_LABEL: Record<TrustBand, string> = { good: "Good", watch: "Watch", contact: "Contact" };
export const BAND_TONE: Record<TrustBand, Tone> = { good: "green", watch: "amber", contact: "red" };

export const KIND_LABEL: Record<TrustKind, string> = {
  RFID_REPEAT_TAP: "Card tapped twice on a trip",
  WRONG_BUS: "Tried another bus",
  FAKE_GPS: "Fake GPS location",
  DOOR_CODE_FAR: "Door code scanned away from the bus",
  ID_MISMATCH: "ID card did not match",
  FACE_SPOOF: "Face ID spoof (photo or screen)",
};
export const kindLabel = (kind: string) => (KIND_LABEL as Record<string, string>)[kind] ?? kind;

export const STATUS_LABEL: Record<ReviewStatus, string> = { OPEN: "Not reviewed", CHECKED: "Seen by conductor", EXCUSED: "Excused", CONFIRMED: "Confirmed" };
export const STATUS_TONE: Record<ReviewStatus, Tone> = { OPEN: "amber", CHECKED: "blue", EXCUSED: "green", CONFIRMED: "red" };
/** EXCUSED and CONFIRMED are final; OPEN and CHECKED can still be reviewed after a call. */
export const canReviewFlag = (s: ReviewStatus) => s === "OPEN" || s === "CHECKED";

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
export const scorePct = (score: number) => clamp(score);

/** "Score 45 of 100" */
export const scoreLabel = (score: number) => `Score ${clamp(score)} of 100`;

/** IST date and time, e.g. "12 Feb, 7:42 am". */
export function trustWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** Row sub line: "BT22CSE014 · Bus 37 · 2 not reviewed". */
export function studentSubLine(s: Pick<TrustStudentRow, "studentIdCode" | "busNumber" | "openCount">): string {
  return [s.studentIdCode, s.busNumber ? `Bus ${s.busNumber}` : null, s.openCount > 0 ? `${s.openCount} not reviewed` : null].filter(Boolean).join(" · ");
}

/** Lowest score first, then the latest incident first (the server sorts too; this keeps the order after filters). */
export function sortStudents<T extends Pick<TrustStudentRow, "score" | "lastIncidentAt">>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.score - b.score || String(b.lastIncidentAt ?? "").localeCompare(String(a.lastIncidentAt ?? "")));
}

export function searchStudents<T extends Pick<TrustStudentRow, "fullName" | "studentIdCode" | "busNumber">>(rows: T[], q: string): T[] {
  const n = q.trim().toLowerCase();
  if (!n) return rows;
  return rows.filter((r) => [r.fullName, r.studentIdCode, r.busNumber ? `bus ${r.busNumber}` : null].some((v) => v && v.toLowerCase().includes(n)));
}

/** One line of incident details from `details` jsonb: bus, seat, taps, distance. */
export function flagDetailLine(flag: { busNumber: string | null; details: Record<string, unknown> }): string {
  const d = flag.details ?? {};
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : typeof v === "number" ? String(v) : null);
  const bus = flag.busNumber ?? str(d.busNumber);
  const seat = str(d.seatNumber);
  const dist = typeof d.distanceM === "number" && Number.isFinite(d.distanceM) ? `${Math.round(d.distanceM)} m from the bus` : null;
  const first = tapClock(str(d.firstTapAt));
  const again = tapClock(str(d.tapAt));
  const taps = first && again ? `First tap ${first} · Again ${again}` : null;
  return [bus ? `Bus ${bus}` : null, seat ? `Seat ${seat}` : null, taps, dist].filter(Boolean).join(" · ");
}

export const NOTE_MAX = 500;
/** Review note: 1–500 characters after trimming. */
export function reviewNoteError(note: string): string | null {
  const t = note.trim();
  if (!t) return "Write what the student said.";
  if (t.length > NOTE_MAX) return `Keep the note under ${NOTE_MAX} characters.`;
  return null;
}

// ── Settings form ─────────────────────────────────────────────────────────────

export type TrustSettingsForm = { windowDays: string; watchBelow: string; contactBelow: string; points: Record<TrustKind, string> };
export type TrustSettingsErrors = Partial<Record<"windowDays" | "watchBelow" | "contactBelow" | TrustKind, string>>;

export function formOf(s: TrustSettings): TrustSettingsForm {
  return {
    windowDays: String(s.windowDays),
    watchBelow: String(s.watchBelow),
    contactBelow: String(s.contactBelow),
    points: Object.fromEntries(TRUST_KINDS.map((k) => [k, String(s.points[k])])) as Record<TrustKind, string>,
  };
}
export const defaultForm = () => formOf(DEFAULT_TRUST_SETTINGS);

const parseIntField = (v: string): number | null => (/^\s*\d{1,4}\s*$/.test(v) ? Number(v.trim()) : null);

/** Checks the form with the server's limits. Returns the settings to send, or the error of each bad field. */
export function validateTrustForm(f: TrustSettingsForm): { ok: true; value: TrustSettings } | { ok: false; errors: TrustSettingsErrors } {
  const errors: TrustSettingsErrors = {};
  const { windowDays: wl, points: pl, threshold } = TRUST_LIMITS;
  const windowDays = parseIntField(f.windowDays);
  if (windowDays == null || windowDays < wl.min || windowDays > wl.max) errors.windowDays = `Enter whole days from ${wl.min} to ${wl.max}.`;
  const watch = parseIntField(f.watchBelow);
  const contact = parseIntField(f.contactBelow);
  if (watch == null || watch < 1 || watch > threshold.max) errors.watchBelow = `Enter a score from 1 to ${threshold.max}.`;
  if (contact == null || contact < 1 || contact > threshold.max) errors.contactBelow = `Enter a score from 1 to ${threshold.max}.`;
  else if (watch != null && !errors.watchBelow && contact >= watch) errors.contactBelow = "Contact must be lower than Watch.";
  const points = {} as Record<TrustKind, number>;
  for (const k of TRUST_KINDS) {
    const p = parseIntField(f.points[k]);
    if (p == null || p < pl.min || p > pl.max) errors[k] = `Enter points from ${pl.min} to ${pl.max}.`;
    else points[k] = p;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { windowDays: windowDays!, watchBelow: watch!, contactBelow: contact!, points } };
}

/** "Good 80 and up · Watch 50–79 · Contact below 50 · last 90 days" */
export function bandsLine(s: Pick<TrustSettings, "watchBelow" | "contactBelow" | "windowDays">): string {
  return `Good ${s.watchBelow} and up · Watch ${s.contactBelow}–${s.watchBelow - 1} · Contact below ${s.contactBelow} · last ${s.windowDays} days`;
}
