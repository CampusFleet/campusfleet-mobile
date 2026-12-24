/** Terms editor helpers, ported from platform src/lib/terms.ts and src/components/super-admin/SuperAdminTermsView.tsx. */
import { addDaysToDate } from "../trips/dates";

/** Same as the web TERMS_MIN_NOTICE_DAYS; the server enforces it too. */
export const TERMS_MIN_NOTICE_DAYS = 7;

export interface TermsSection {
  title: string;
  points: string[];
}
export interface TermsVersion {
  version: string;
  summary: string;
  sections: TermsSection[];
  effectiveAt: string;
  publishedAt: string;
  cancelledAt: string | null;
  recipients: number;
}
/** Editable section: points are one text box, one point per line. */
export interface DraftSection {
  title: string;
  points: string;
}

export function pickVersions<T extends { effectiveAt: string; cancelledAt: string | null }>(versions: T[], now: Date = new Date()) {
  const live = versions.filter((v) => !v.cancelledAt).sort((a, b) => Date.parse(a.effectiveAt) - Date.parse(b.effectiveAt));
  const past = live.filter((v) => Date.parse(v.effectiveAt) <= now.getTime());
  return { current: past[past.length - 1] ?? null, upcoming: live.find((v) => Date.parse(v.effectiveAt) > now.getTime()) ?? null };
}

export const toDraft = (sections: TermsSection[]): DraftSection[] => sections.map((s) => ({ title: s.title, points: s.points.join("\n") }));

export const fromDraft = (draft: DraftSection[]): TermsSection[] =>
  draft
    .map((s) => ({ title: s.title.trim(), points: s.points.split("\n").map((p) => p.trim()).filter(Boolean) }))
    .filter((s) => s.title || s.points.length);

/** Today in India time as YYYY-MM-DD. */
export function todayIst(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

export const earliestEffectiveDay = (now: Date = new Date()) => addDaysToDate(todayIst(now), TERMS_MIN_NOTICE_DAYS);

/** The new terms apply from 00:00 India time on the chosen day. */
export const effectiveAtFor = (day: string) => `${day}T00:00:00+05:30`;

/** First problem with the form, or null when it can be published. */
export function draftError(day: string, summary: string, draft: DraftSection[], now: Date = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < earliestEffectiveDay(now)) {
    return `Choose an effective date at least ${TERMS_MIN_NOTICE_DAYS} days from today.`;
  }
  if (summary.trim().length < 10) return "Describe what changed. Users see this in the email and in the app.";
  const sections = fromDraft(draft);
  if (!sections.length || sections.some((s) => !s.title || !s.points.length)) return "Every section needs a title and at least one point.";
  return null;
}
