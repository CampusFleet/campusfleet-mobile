/** Seat map model (pure, unit-tested): the bus's real seat map, who sits where, teacher seats. */
import { buildSeatRows, type SeatCell } from "@/lib/seat-map";
import type { Rider } from "@/features/crew/derive";
import type { DutyTrip } from "@/features/crew/schemas";

export type SeatState = "BOARDED" | "AWAITING" | "TEACHER" | "FREE";
export interface SeatView {
  code: string;
  state: SeatState;
  rider: Rider | null;
}
export interface SeatRowView {
  row: number;
  left: (SeatView | null)[];
  middle: SeatView | null;
  right: (SeatView | null)[];
}

export function seatModel(trip: DutyTrip, riders: Rider[]): { rows: SeatRowView[]; seats: string[]; teacherSeats: number } {
  const capacity = Number(trip.bus.capacity || 0);
  // Unknown capacity and no saved map: no made-up layout.
  if (!trip.bus.seatMap && capacity <= 0) return { rows: [], seats: [], teacherSeats: 0 };
  const { rows, allSeats } = buildSeatRows({
    capacity,
    seatLayout: trip.bus.seatLayout,
    totalRows: trip.bus.totalRows ?? null,
    seatMap: trip.bus.seatMap ?? null,
  });
  const teacherCount = Math.max(0, Number(trip.bus.teacherSeatsCount || 0));
  const teacherSet = new Set(allSeats.slice(0, Math.min(teacherCount, allSeats.length)));
  const bySeat = new Map<string, Rider>();
  for (const r of riders) if (r.seat && !r.isAbsent) bySeat.set(r.seat.toUpperCase(), r);
  const view = (c: SeatCell | null): SeatView | null => {
    if (!c || !c.exists) return null;
    const rider = bySeat.get(c.code) ?? null;
    const state: SeatState = rider ? (rider.isBoarded ? "BOARDED" : "AWAITING") : teacherSet.has(c.code) ? "TEACHER" : "FREE";
    return { code: c.code, state, rider };
  };
  return {
    rows: rows.map((r) => ({ row: r.row, left: r.left.map(view), middle: view(r.middle), right: r.right.map(view) })),
    seats: allSeats,
    teacherSeats: teacherSet.size,
  };
}
