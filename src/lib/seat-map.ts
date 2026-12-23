import type { SeatMap } from "./types";

export interface SeatCell {
  code: string;
  row: number;
  col: number;
  side: "left" | "right" | "bench";
  exists: boolean;
}

function parseLayout(layout?: string | null): { left: number; right: number } {
  const m = /^([1-4])x([1-4])$/.exec((layout || "").trim());
  if (!m) return { left: 2, right: 2 };
  return { left: Number(m[1]), right: Number(m[2]) };
}

const letters = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => String.fromCharCode(65 + from + i));

export interface SeatRow {
  row: number;
  left: SeatCell[];
  middle: SeatCell | null;
  right: SeatCell[];
}

/** Builds structured rows matching CampusFleet's server seat-map logic (src/lib/seat-map.ts). */
export function buildSeatRows(bus: {
  capacity?: number | null;
  seatLayout?: string | null;
  totalRows?: number | null;
  seatMap?: SeatMap | null;
}): { rows: SeatRow[]; allSeats: string[] } {
  const map = bus.seatMap;
  const { left, right } = parseLayout(map?.layout || bus.seatLayout);
  const perRow = left + right;
  const capacity = Math.max(1, Number(bus.capacity) || 40);
  const rowCount = map?.rows
    ? Math.max(1, Math.min(20, map.rows))
    : bus.totalRows && bus.totalRows > 0
      ? bus.totalRows
      : Math.max(1, Math.ceil(capacity / perRow));
  const backBench = map ? map.backBench : rowCount > 1;
  const removed = new Set((map?.removed || []).map((s) => s.toUpperCase()));

  const L = letters(left);
  const R = letters(right, left);
  const rows: SeatRow[] = [];
  const allSeats: string[] = [];

  for (let r = 1; r <= rowCount; r++) {
    const isBench = backBench && r === rowCount && rowCount > 1;
    const leftCells: SeatCell[] = L.map((c, i) => {
      const code = `${r}${c}`;
      const exists = !removed.has(code) && (map ? true : allSeats.length < capacity);
      if (exists) allSeats.push(code);
      return { code, row: r, col: i, side: "left", exists };
    });
    let middle: SeatCell | null = null;
    if (isBench) {
      const code = `${r}M`;
      const exists = !removed.has(code) && (map ? true : allSeats.length < capacity);
      if (exists) allSeats.push(code);
      middle = { code, row: r, col: left, side: "bench", exists };
    }
    const rightCells: SeatCell[] = R.map((c, i) => {
      const code = `${r}${c}`;
      const exists = !removed.has(code) && (map ? true : allSeats.length < capacity);
      if (exists) allSeats.push(code);
      return { code, row: r, col: left + 1 + i, side: "right", exists };
    });
    rows.push({ row: r, left: leftCells, middle, right: rightCells });
  }

  return { rows, allSeats };
}
