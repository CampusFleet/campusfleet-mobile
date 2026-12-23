/**
 * Seat map of one bus (copy of platform src/lib/seat-map.ts, pure): a template (left × right seats per row,
 * rows, back bench) plus the seats that do not exist. Seat names: row number + letter (A, B left; C, D right
 * in 2x2; M = middle of the back bench).
 */
import type { SeatMap } from "../types";

export interface SeatCell {
  code: string;
  row: number;
  col: number;
  side: "left" | "right" | "bench";
  exists: boolean;
}

export function parseSeatLayout(layoutStr?: string | null): { left: number; right: number } {
  const m = /^(\d+)\s*[xX+]\s*(\d+)$/.exec((layoutStr || "").trim());
  if (m) {
    const left = parseInt(m[1], 10);
    const right = parseInt(m[2], 10);
    if (left > 0 && right > 0) return { left, right };
  }
  return { left: 0, right: 0 };
}

const letters = (n: number, from = 0) => Array.from({ length: n }, (_, i) => String.fromCharCode(65 + from + i));

/** Every cell of the template, including removed seats. Front row first, left to right. */
export function seatMapCells(map: SeatMap): SeatCell[] {
  const { left, right } = parseSeatLayout(map.layout);
  const removed = new Set(map.removed.map((s) => s.toUpperCase()));
  const L = letters(left);
  const R = letters(right, left);
  const cells: SeatCell[] = [];
  for (let r = 1; r <= map.rows; r++) {
    const bench = map.backBench && r === map.rows && map.rows > 1;
    L.forEach((c, i) => cells.push({ code: `${r}${c}`, row: r, col: i, side: "left", exists: !removed.has(`${r}${c}`) }));
    if (bench) cells.push({ code: `${r}M`, row: r, col: left, side: "bench", exists: !removed.has(`${r}M`) });
    R.forEach((c, i) => cells.push({ code: `${r}${c}`, row: r, col: left + 1 + i, side: "right", exists: !removed.has(`${r}${c}`) }));
  }
  return cells;
}

export function seatsFromMap(map: SeatMap): string[] {
  return seatMapCells(map)
    .filter((c) => c.exists)
    .map((c) => c.code);
}

/** The old generated grid (bus without a seat map): capacity × layout × rows, back bench on the last row. */
export function generateSeatLayout(capacity: number, layout = "NONE", customRows?: number): string[] {
  if (!capacity || capacity <= 0 || !layout || layout === "NONE") return [];
  const { left, right } = parseSeatLayout(layout);
  if (left <= 0 || right <= 0) return [];
  const leftCols = letters(left);
  const rightCols = letters(right, left);
  const regular = [...leftCols, ...rightCols];
  if (capacity <= regular.length && (!customRows || customRows <= 1)) return regular.slice(0, capacity).map((c) => `1${c}`);
  const totalRows = customRows && customRows > 0 ? customRows : Math.max(2, Math.ceil((capacity - 1) / regular.length));
  const seats: string[] = [];
  for (let r = 1; r <= totalRows; r++) {
    const cols = r === totalRows ? [...leftCols, "M", ...rightCols] : regular;
    for (const c of cols) if (seats.length < capacity) seats.push(`${r}${c}`);
  }
  return seats;
}

/** A seat map matching the old generated grid, as the editor's starting point. */
export function templateSeatMap(bus: { capacity?: number | null; seatLayout?: string | null; totalRows?: number | null }): SeatMap {
  const layout = /^[1-4]x[1-4]$/.test(bus.seatLayout || "") ? (bus.seatLayout as string) : "2x2";
  const seats = generateSeatLayout(Number(bus.capacity) || 41, layout, bus.totalRows ?? undefined);
  const rows = Math.max(1, ...seats.map((s) => parseInt(s, 10) || 1));
  const map: SeatMap = { v: 1, layout, rows, backBench: rows > 1, removed: [] };
  const have = new Set(seats);
  map.removed = seatsFromMap(map).filter((s) => !have.has(s));
  return map;
}

/** Changing the template keeps only removed seats that still exist in it. */
export function patchSeatMap(map: SeatMap, patch: Partial<SeatMap>): SeatMap {
  const next = { ...map, ...patch };
  const valid = new Set(seatMapCells({ ...next, removed: [] }).map((c) => c.code));
  return { ...next, removed: next.removed.filter((s) => valid.has(s)) };
}
