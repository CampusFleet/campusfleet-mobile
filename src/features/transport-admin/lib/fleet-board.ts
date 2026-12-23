/**
 * Bus → route board, pure (copy of platform src/lib/manager/fleet-board.ts). A draft maps busId → routeId
 * (null = not on a route). Publishing sends only the buses whose route changed; a bus that takes another
 * bus's place (`replacementsOf`) also takes that bus's runs that have not started.
 */
export type Assignments = Record<number, string | null>;

export interface BoardBus {
  id: number;
  routeId: string | null;
  capacity: number | null;
  status: string | null;
}

export interface BusChange {
  busId: number;
  from: string | null;
  to: string | null;
}

/** Peak buffer used for "buses needed" (same 10% as Passenger demand). */
export const PEAK_BUFFER = 1.1;

export const isInService = (b: Pick<BoardBus, "status">) => b.status !== "MAINTENANCE" && b.status !== "INACTIVE";

export function assignmentsOf(buses: BoardBus[]): Assignments {
  const out: Assignments = {};
  for (const b of buses) out[b.id] = b.routeId ?? null;
  return out;
}

export function averageCapacity(buses: BoardBus[]): number | null {
  const caps = buses.filter(isInService).map((b) => Number(b.capacity)).filter((c) => Number.isFinite(c) && c > 0);
  if (caps.length === 0) return null;
  return Math.round(caps.reduce((a, c) => a + c, 0) / caps.length);
}

export function busesNeeded(riders: number, avgCapacity: number | null): number | null {
  if (riders <= 0) return 0;
  if (!avgCapacity || avgCapacity <= 0) return null;
  return Math.ceil(Math.ceil(riders * PEAK_BUFFER) / avgCapacity);
}

export function moveBus(draft: Assignments, busId: number, to: string | null, swapWith?: number | null): Assignments {
  if (!(busId in draft)) return draft;
  const from = draft[busId] ?? null;
  const next: Assignments = { ...draft, [busId]: to };
  if (swapWith != null && swapWith !== busId && swapWith in draft && (draft[swapWith] ?? null) === to) next[swapWith] = from;
  return next;
}

export function diffAssignments(saved: Assignments, draft: Assignments): BusChange[] {
  return Object.keys(draft)
    .map(Number)
    .sort((a, b) => a - b)
    .filter((id) => (saved[id] ?? null) !== (draft[id] ?? null))
    .map((busId) => ({ busId, from: saved[busId] ?? null, to: draft[busId] ?? null }));
}

export function affectedRoutes(changes: BusChange[]): string[] {
  const s = new Set<string>();
  for (const c of changes) {
    if (c.from) s.add(c.from);
    if (c.to) s.add(c.to);
  }
  return Array.from(s).sort();
}

export interface Replacement {
  out: number;
  in: number;
  route: string;
}

export function replacementsOf(changes: BusChange[]): Replacement[] {
  const out: Replacement[] = [];
  for (const route of affectedRoutes(changes)) {
    const left = changes.filter((c) => c.from === route).map((c) => c.busId).sort((a, b) => a - b);
    const joined = changes.filter((c) => c.to === route).map((c) => c.busId).sort((a, b) => a - b);
    for (let i = 0; i < Math.min(left.length, joined.length); i++) out.push({ out: left[i], in: joined[i], route });
  }
  return out;
}

export function routeHealth(riders: number, needed: number | null, placed: number): { tone: "neutral" | "red" | "amber" | "green"; text: string } {
  if (riders === 0) return { tone: "neutral", text: placed ? "No riders yet" : "No riders" };
  if (needed == null) return { tone: "neutral", text: "Seats not set" };
  if (placed < needed) return { tone: "red", text: `Needs ${needed - placed} more bus${needed - placed === 1 ? "" : "es"}` };
  if (placed > needed) return { tone: "amber", text: `${placed - needed} extra bus${placed - needed === 1 ? "" : "es"}` };
  return { tone: "green", text: "Covered" };
}
