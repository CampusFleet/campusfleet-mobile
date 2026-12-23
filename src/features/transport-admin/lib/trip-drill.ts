/** Grouping for the Trips drill-down (date → shift → route → bus). Pure copy of platform src/lib/transport-admin/trip-drill.ts. */
import type { FleetRun } from "../types";

export interface RunGroup {
  key: string;
  title: string;
  runs: FleetRun[];
  buses: number;
  riders: number;
  boarded: number;
  seats: number;
}

const toMin = (t: string | null | undefined) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(t || "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : 24 * 60;
};

function summarise(key: string, title: string, runs: FleetRun[]): RunGroup {
  return {
    key,
    title,
    runs,
    buses: new Set(runs.map((r) => r.bus?.id).filter((b) => b != null)).size,
    riders: runs.reduce((s, r) => s + r.riders.assigned, 0),
    boarded: runs.reduce((s, r) => s + r.riders.boarded, 0),
    seats: runs.reduce((s, r) => s + (r.bus?.capacity || 0), 0),
  };
}

/** Shifts of a day, earliest first. Runs without a shift group under "none". */
export function groupByShift(runs: FleetRun[]): RunGroup[] {
  const m = new Map<string, FleetRun[]>();
  for (const r of runs) {
    const k = r.shiftId || "none";
    m.set(k, [...(m.get(k) || []), r]);
  }
  return Array.from(m.entries())
    .map(([k, list]) => summarise(k, list[0].shift?.name || "Shift not set", list))
    .sort((a, b) => toMin(a.runs[0].shift?.start) - toMin(b.runs[0].shift?.start) || a.title.localeCompare(b.title));
}

/** Routes of a shift, by name. */
export function groupByRoute(runs: FleetRun[]): RunGroup[] {
  const m = new Map<string, FleetRun[]>();
  for (const r of runs) {
    const k = r.routeId || "none";
    m.set(k, [...(m.get(k) || []), r]);
  }
  return Array.from(m.entries())
    .map(([k, list]) => summarise(k, list[0].routeName || "Route not set", list))
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** Buses of a route, by bus number. */
export function sortByBus(runs: FleetRun[]): FleetRun[] {
  return runs.slice().sort((a, b) => Number(a.bus?.number ?? 9999) - Number(b.bus?.number ?? 9999));
}

/** Date card state: running / upcoming / all done / n of m done / today. */
export function dayState(d: { date: string; runs: number; completed: number; inProgress: number }, today: string): { label: string; tone: "blue" | "brand" | "green" | "neutral" } {
  if (d.inProgress > 0) return { label: `${d.inProgress} running`, tone: "blue" };
  if (d.date > today) return { label: "Upcoming", tone: "brand" };
  if (d.completed === d.runs) return { label: "All done", tone: "green" };
  if (d.date < today) return { label: `${d.completed} of ${d.runs} done`, tone: "neutral" };
  return { label: "Today", tone: "brand" };
}
