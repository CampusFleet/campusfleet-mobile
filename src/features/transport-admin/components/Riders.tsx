/**
 * Riders of one run (staff screens): as a list grouped by stop, or on the bus seat layout. Tap a rider or a
 * taken seat for the detail sheet (status, ID, class, stop, seat, boarding time, phone).
 */
import { useMemo, useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { MapPin, Users } from "lucide-react-native";
import { Badge, Button, Card, EmptyState, Segmented } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { formatDateTime } from "../lib/format";
import { templateSeatMap } from "../lib/seat-map";
import type { DutyPassenger, DutyTrip } from "../types";
import { Avatar } from "./Avatar";
import { KeyValue } from "./controls";
import { FormSheet } from "./FormSheet";
import { SeatGrid, type SeatState } from "./SeatGrid";

export function riderStatus(status: string): { label: string; tone: "green" | "neutral" | "red" | "brand" } {
  if (status === "BOARDED" || status === "ALIGHTED" || status === "COMPLETED") return { label: status === "BOARDED" ? "Boarded" : "Dropped off", tone: "green" };
  if (status === "ABSENT" || status === "NO_SHOW") return { label: "Absent", tone: "red" };
  if (status === "SEAT_SELECTED") return { label: "Seat chosen", tone: "brand" };
  return { label: "Booked", tone: "neutral" };
}

function seatState(status: string): SeatState {
  const s = riderStatus(status);
  return s.tone === "green" ? "boarded" : s.tone === "red" ? "absent" : "taken";
}

export function RiderRow({ p, onPress }: { p: DutyPassenger; onPress: () => void }) {
  const { colors } = useTheme();
  const st = riderStatus(p.status);
  const sub = [p.kind === "TEACHER" ? "Teacher" : p.studentIdCode || "ID not set", p.kind === "STUDENT" ? p.className : null].filter(Boolean).join(" · ");
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${p.fullName}, ${sub}, ${st.label}, ${p.seat ? `seat ${p.seat}` : "no seat"}`}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8, opacity: pressed ? 0.8 : 1 })}
    >
      <Avatar name={p.fullName} uri={p.photoUrl} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
          {p.fullName}
        </Text>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 4 }}>
        <Badge tone={st.tone}>{st.label}</Badge>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{p.seat ? `Seat ${p.seat}` : "No seat"}</Text>
      </View>
    </Pressable>
  );
}

export function RiderSheet({ p, onClose }: { p: DutyPassenger | null; onClose: () => void }) {
  const { colors } = useTheme();
  if (!p) return null;
  const st = riderStatus(p.status);
  return (
    <FormSheet open title={p.fullName} onClose={onClose}>
      <View style={{ alignItems: "center" }}>
        <Avatar name={p.fullName} uri={p.photoUrl} size={96} />
      </View>
      <Card>
        <KeyValue
          rows={[
            ["Status", <Badge key="s" tone={st.tone}>{st.label}</Badge>],
            [p.kind === "TEACHER" ? "Role" : "Student ID", p.kind === "TEACHER" ? "Teacher" : p.studentIdCode || "Not set"],
            ...(p.kind === "STUDENT" ? ([["Class", p.className || "Not set"]] as Array<[string, string]>) : []),
            ["Stop", p.boardingStopName || "Not set"],
            ["Seat", p.seat || "No seat yet"],
            ["Boarded at", p.boardedAt ? formatDateTime(p.boardedAt) : "Not boarded"],
            ["Phone", p.phone || "Not set"],
          ]}
        />
      </Card>
      {p.phone ? <Button variant="secondary" label={`Call ${p.phone}`} onPress={() => void Linking.openURL(`tel:${p.phone}`)} /> : null}
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Boarding is marked by the crew on the bus.</Text>
    </FormSheet>
  );
}

export function RidersView({ riders, trip }: { riders: DutyPassenger[]; trip: DutyTrip | null }) {
  const { colors } = useTheme();
  const [view, setView] = useState<"LIST" | "SEATS">("LIST");
  const [picked, setPicked] = useState<DutyPassenger | null>(null);
  const byStop = useMemo(() => {
    const m = new Map<string, DutyPassenger[]>();
    for (const p of riders) {
      const k = p.boardingStopName || "Stop not set";
      m.set(k, [...(m.get(k) || []), p]);
    }
    return Array.from(m.entries());
  }, [riders]);
  const states = useMemo(() => {
    const s: Record<string, SeatState> = {};
    for (const p of riders) if (p.seat) s[p.seat] = seatState(p.status);
    return s;
  }, [riders]);
  const unseated = riders.filter((p) => !p.seat);
  if (riders.length === 0) {
    return (
      <Card>
        <EmptyState icon={<Users size={22} color={colors.mutedForeground} />} title="No riders on this run" description="Riders appear when students and teachers are booked on it." />
      </Card>
    );
  }
  const seatMap = trip?.bus ? trip.bus.seatMap ?? templateSeatMap(trip.bus) : null;
  return (
    <View style={{ gap: 12 }}>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: "LIST", label: "List" },
          { value: "SEATS", label: "Bus layout" },
        ]}
      />
      {view === "LIST" ? (
        byStop.map(([stop, list]) => (
          <Card key={stop}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <MapPin size={16} color={colors.primary} />
              <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{stop}</Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{list.length}</Text>
            </View>
            {list.map((p) => (
              <RiderRow key={p.reservationId} p={p} onPress={() => setPicked(p)} />
            ))}
          </Card>
        ))
      ) : (
        <>
          <Card>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Tap a taken seat to see who sits there.</Text>
            {seatMap ? (
              <SeatGrid
                map={seatMap}
                states={states}
                teacherSeats={trip?.bus?.teacherSeatsCount || 0}
                label={`Bus ${trip?.bus?.busNumber ?? ""} seats`}
                onSeatPress={(code) => {
                  const p = riders.find((x) => x.seat === code);
                  if (p) setPicked(p);
                }}
              />
            ) : (
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>This run has no bus, so there is no seat layout.</Text>
            )}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Badge tone="brand">Taken</Badge>
              <Badge tone="green">Boarded</Badge>
              <Badge tone="red">Absent</Badge>
              <Badge>Free</Badge>
            </View>
          </Card>
          {unseated.length > 0 ? (
            <Card>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>No seat yet ({unseated.length})</Text>
              {unseated.map((p) => (
                <RiderRow key={p.reservationId} p={p} onPress={() => setPicked(p)} />
              ))}
            </Card>
          ) : null}
        </>
      )}
      <RiderSheet p={picked} onClose={() => setPicked(null)} />
    </View>
  );
}
