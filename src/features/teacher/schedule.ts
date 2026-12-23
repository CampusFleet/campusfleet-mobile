/**
 * Class timetable logic (pure; web: TeacherScheduleShiftView). One entry per class and weekday: bus to campus,
 * bus home, or day off. Presets and "turn a day on" fill the class's usual shifts so no day is saved as "on"
 * with no bus (the server also refuses that).
 */
import type { ScheduleData, Shift } from "./api";

export const DAYS = [
  { key: "MONDAY", label: "Monday", short: "Mon" },
  { key: "TUESDAY", label: "Tuesday", short: "Tue" },
  { key: "WEDNESDAY", label: "Wednesday", short: "Wed" },
  { key: "THURSDAY", label: "Thursday", short: "Thu" },
  { key: "FRIDAY", label: "Friday", short: "Fri" },
  { key: "SATURDAY", label: "Saturday", short: "Sat" },
  { key: "SUNDAY", label: "Sunday", short: "Sun" },
] as const;
export type DayKey = (typeof DAYS)[number]["key"];

export interface DayState {
  incoming: string | null;
  outgoing: string | null;
  off: boolean;
  notes: string;
}
export type ScheduleMap = Record<string, DayState>;
export type Preset = "STANDARD" | "EXAM_HALFDAY" | "FULLDAY" | "ALL_OFF";

export const keyOf = (classId: string, day: string) => `${classId}_${day.toUpperCase()}`;

export const incomingShifts = (shifts: Shift[]) => shifts.filter((s) => s.direction === "HOME_TO_CAMPUS" || s.type === "MORNING");
export const outgoingShifts = (shifts: Shift[]) => shifts.filter((s) => s.direction === "CAMPUS_TO_HOME" || s.type === "EVENING" || s.type === "AFTERNOON");

function defaults(shifts: Shift[]) {
  const ins = incomingShifts(shifts);
  const outs = outgoingShifts(shifts);
  const incoming = ins[0]?.id || shifts[0]?.id || null;
  const evening = outs.find((s) => s.type === "EVENING")?.id || outs[0]?.id || incoming;
  const half = outs.find((s) => s.type === "AFTERNOON" || (s.name || "").toLowerCase().includes("afternoon"))?.id || evening;
  return { incoming, evening, half };
}

/** Saved rows first; missing days get the standard week (Mon–Fri full day, Sat half day, Sun off). */
export function buildScheduleMap(data: ScheduleData): ScheduleMap {
  const map: ScheduleMap = {};
  for (const r of data.schedules) {
    map[keyOf(r.class_id, r.day_of_week)] = { incoming: r.incoming_shift_id, outgoing: r.outgoing_shift_id, off: r.is_today_off, notes: r.notes || "" };
  }
  const d = defaults(data.shifts);
  for (const c of data.classes) {
    for (const day of DAYS) {
      const k = keyOf(c.id, day.key);
      if (map[k]) continue;
      const sun = day.key === "SUNDAY";
      const sat = day.key === "SATURDAY";
      map[k] = { incoming: sun ? null : d.incoming, outgoing: sun ? null : sat ? d.half : d.evening, off: sun, notes: "" };
    }
  }
  return map;
}

export function applyPreset(map: ScheduleMap, classIds: string[], preset: Preset, shifts: Shift[]): ScheduleMap {
  const d = defaults(shifts);
  const next = { ...map };
  for (const cId of classIds) {
    for (const day of DAYS) {
      const sun = day.key === "SUNDAY";
      const sat = day.key === "SATURDAY";
      const k = keyOf(cId, day.key);
      if (preset === "STANDARD") next[k] = { incoming: sun ? null : d.incoming, outgoing: sun ? null : sat ? d.half : d.evening, off: sun, notes: sat ? "Saturday half-day session" : "" };
      else if (preset === "EXAM_HALFDAY") next[k] = { incoming: sun ? null : d.incoming, outgoing: sun ? null : d.half, off: sun, notes: "Mid-term / Exam half-day schedule" };
      else if (preset === "FULLDAY") next[k] = { incoming: sun ? null : d.incoming, outgoing: sun ? null : d.evening, off: sun, notes: "Full day lecture schedule" };
      else next[k] = { incoming: null, outgoing: null, off: true, notes: "Academic recess / No transit scheduled" };
    }
  }
  return next;
}

/** Turning a day on fills the class's most used shifts on its other on-days, else the first ones. */
export function turnDayOn(map: ScheduleMap, classId: string, day: DayKey, shifts: Shift[]): DayState {
  const cur = map[keyOf(classId, day)] || { incoming: null, outgoing: null, off: false, notes: "" };
  const others = DAYS.map((d) => map[keyOf(classId, d.key)]).filter((d): d is DayState => Boolean(d && !d.off));
  const most = (k: "incoming" | "outgoing") => {
    const n = new Map<string, number>();
    for (const d of others) if (d[k]) n.set(d[k]!, (n.get(d[k]!) || 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  };
  const outs = outgoingShifts(shifts);
  return {
    ...cur,
    off: false,
    incoming: cur.incoming || most("incoming") || incomingShifts(shifts)[0]?.id || null,
    outgoing: cur.outgoing || most("outgoing") || outs.find((s) => s.type === "EVENING")?.id || outs[0]?.id || null,
  };
}

/** Days that are on but have no bus (the server refuses to save them). */
export function daysMissingBus(map: ScheduleMap, classId: string): string[] {
  return DAYS.filter((d) => {
    const s = map[keyOf(classId, d.key)];
    return s && !s.off && !s.incoming && !s.outgoing;
  }).map((d) => d.label);
}

export function payloadFor(map: ScheduleMap, classId: string) {
  return DAYS.map((d) => {
    const s = map[keyOf(classId, d.key)] || { incoming: null, outgoing: null, off: false, notes: "" };
    return { day_of_week: d.key, incoming_shift_id: s.off ? null : s.incoming, outgoing_shift_id: s.off ? null : s.outgoing, is_today_off: s.off, notes: s.notes || null };
  });
}

export const istDayKey = (): DayKey => (["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"] as const)[new Date(Date.now() + 5.5 * 3600_000).getUTCDay()];
