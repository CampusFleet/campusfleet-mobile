/**
 * Daily bookings (web /transport-admin/academics/reservations, StaffReservationsView): the latest seat
 * reservations with student, bus, stop and seat; cancel a confirmed one (the seat goes back, the waitlist moves
 * up). Data from /api/client-state (latest 250 bookings); cancel POST /api/bookings/cancel.
 */
import { useMemo, useState } from "react";
import { Alert as RNAlert, Text, View } from "react-native";
import { CalendarCheck } from "lucide-react-native";
import { api } from "@/api/client";
import { Badge, Button, Card, EmptyState, QueryState, Screen } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useAction, useClientState } from "../api";
import { Chips, errorText, KeyValue, SearchField, useFlash, usePaged } from "../components/controls";
import { formatDate, sentence } from "../lib/format";

type Filter = "ALL" | "CONFIRMED" | "BOARDED" | "CANCELLED";
const tone = (s: string): "blue" | "green" | "neutral" => (s === "CONFIRMED" ? "blue" : s === "BOARDED" ? "green" : "neutral");

export function ReservationsScreen() {
  const { colors } = useTheme();
  const cs = useClientState();
  const [flash, show] = useFlash();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const cancel = useAction((bookingId: string) => api.post("/api/bookings/cancel", { bookingId }), { clientState: true });
  const rows = useMemo(() => {
    const d = cs.data;
    if (!d) return [];
    const students = new Map(d.students.map((s) => [s.id, s]));
    const stops = new Map(d.stops.map((s) => [s.id, s]));
    const trips = new Map(d.trips.map((t) => [t.id, t]));
    const buses = new Map(d.buses.map((b) => [b.id, b]));
    const needle = q.trim().toLowerCase();
    return d.bookings
      .map((b) => ({ b, s: students.get(b.studentId), stop: stops.get(b.boardingStopId), bus: buses.get(Number(b.busId || trips.get(b.tripId)?.busId)) }))
      .filter(({ b, s }) => (filter === "ALL" || b.status === filter) && (!needle || `${s?.fullName || ""} ${b.bookingCode} ${b.seatNumber || ""}`.toLowerCase().includes(needle)));
  }, [cs.data, q, filter]);
  const paged = usePaged(rows, 30);
  const count = (f: Filter) => (cs.data?.bookings || []).filter((b) => f === "ALL" || b.status === f).length;
  const ask = (id: string, label: string) =>
    RNAlert.alert("Cancel this reservation?", `${label}. The seat goes back to the bus and the next student on the waitlist is promoted.`, [
      { text: "Keep", style: "cancel" },
      {
        text: "Cancel reservation",
        style: "destructive",
        onPress: () =>
          cancel.mutate(id, {
            onSuccess: () => show("Reservation cancelled. The seat is free again."),
            onError: (e) => show(errorText(e, "Could not cancel the reservation."), "danger"),
          }),
      },
    ]);
  return (
    <Screen onRefresh={() => cs.refetch()}>
      {flash}
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>The latest seat bookings, bus allocations and cancellations.</Text>
      <SearchField value={q} onChange={setQ} placeholder="Name, booking code or seat" />
      <Chips<Filter>
        label="Filter by status"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "ALL", label: "All", count: count("ALL") },
          { value: "CONFIRMED", label: "Confirmed", count: count("CONFIRMED") },
          { value: "BOARDED", label: "Boarded", count: count("BOARDED") },
          { value: "CANCELLED", label: "Cancelled", count: count("CANCELLED") },
        ]}
      />
      <QueryState query={cs}>
        {(d) =>
          rows.length === 0 ? (
            <Card>
              <EmptyState
                icon={<CalendarCheck size={22} color={colors.mutedForeground} />}
                title="No reservations found"
                description={d.bookings.length === 0 ? "Bookings appear here once students reserve seats." : "Try another search or status."}
              />
            </Card>
          ) : (
            <>
              {paged.items.map(({ b, s, stop, bus }) => (
                <Card key={b.id}>
                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{s?.fullName || "Name not set"}</Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{b.bookingCode}</Text>
                    </View>
                    <Badge tone={tone(b.status)}>{sentence(b.status)}</Badge>
                  </View>
                  <KeyValue
                    rows={[
                      ["Bus", bus ? `Bus ${bus.busNumber}` : "Not set"],
                      ["Stop", stop?.name || "Not set"],
                      ["Seat", b.seatNumber || (b.waitlistPosition ? `Waitlist ${b.waitlistPosition}` : "Not set")],
                      ["Booked", formatDate(b.createdAt)],
                    ]}
                  />
                  {b.status === "CONFIRMED" ? (
                    <Button variant="danger" label="Cancel reservation" loading={cancel.isPending && cancel.variables === b.id} onPress={() => ask(b.id, `${s?.fullName || "Student"}, ${b.bookingCode}`)} />
                  ) : null}
                </Card>
              ))}
              {paged.more}
            </>
          )
        }
      </QueryState>
    </Screen>
  );
}
