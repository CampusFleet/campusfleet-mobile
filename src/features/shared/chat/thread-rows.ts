/**
 * Rows for the inverted chat list (newest first): messages, "Today / Yesterday / 12 Dec 2026" separators, and
 * messages still being sent. `first` marks the start of a run from one sender (name and bubble corner shown);
 * a run breaks on a new sender, a new day, or a gap of 5 minutes or more.
 */
import type { ChatMessage } from "../schemas";

export interface PendingLike {
  key: string;
  text: string;
  failed: boolean;
}

export type Row =
  | { type: "msg"; key: string; m: ChatMessage; first: boolean }
  | { type: "day"; key: string; label: string }
  | { type: "pending"; key: string; p: any };

const IST = "Asia/Kolkata";
const GROUP_GAP_MS = 5 * 60_000;

/** YYYY-MM-DD in India time. */
export const istDay = (iso: string | number | Date) => new Date(iso).toLocaleDateString("en-CA", { timeZone: IST });

export function dayLabel(day: string, now = Date.now()): string {
  if (day === istDay(now)) return "Today";
  if (day === istDay(now - 86_400_000)) return "Yesterday";
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function buildRows<P extends PendingLike>(messages: ChatMessage[], pending: P[], now = Date.now()): Row[] {
  const sorted = [...messages].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  const rows: Row[] = [];
  let lastDay = "";
  let prev: ChatMessage | null = null;
  for (const m of sorted) {
    const day = m.createdAt ? istDay(m.createdAt) : lastDay;
    if (day && day !== lastDay) {
      rows.push({ type: "day", key: `day-${day}`, label: dayLabel(day, now) });
      lastDay = day;
      prev = null;
    }
    const gap = prev && m.createdAt && prev.createdAt ? Date.parse(m.createdAt) - Date.parse(prev.createdAt) : Infinity;
    const first = !prev || prev.senderId !== m.senderId || Boolean(prev.mine) !== Boolean(m.mine) || gap >= GROUP_GAP_MS;
    rows.push({ type: "msg", key: m.id, m, first });
    prev = m;
  }
  if (pending.length) {
    const today = istDay(now);
    if (lastDay !== today) rows.push({ type: "day", key: `day-${today}`, label: "Today" });
    for (const p of pending) rows.push({ type: "pending", key: p.key, p });
  }
  return rows.reverse();
}
