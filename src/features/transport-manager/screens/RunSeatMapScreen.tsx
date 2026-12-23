/**
 * /transport-manager/seat-map?tripId=: a run's seat map and passenger list (manager version of the conductor
 * seat map; GET /api/crew/duty, POST /api/crew/attendance). Managers may mark any run (server: canActOnTrip).
 * Tap a taken seat to see who sits there; tap a free seat to board a waiting rider into it.
 */
import { useMemo, useState } from "react";
import { Stack } from "expo-router";
import { Alert as NativeAlert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Phone, Users } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Segmented, Skeleton } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { buildSeatRows, type SeatCell } from "@/lib/seat-map";
import { useTheme } from "@/lib/theme-context";
import { useMarkAttendance, useRunDuty } from "../api";
import { BadgeRow, Body, ChipTabs, Muted, Sheet } from "../components/kit";
import { RunPicker } from "../components/RunPicker";
import { busLabel, timeIst } from "../format";
import type { CrewDuty, DutyPassenger } from "../schemas";

const STATUS_LABEL: Record<string, string> = { ASSIGNED: "Waiting", SEAT_SELECTED: "Seat chosen", BOARDED: "Boarded", ALIGHTED: "Got off", ABSENT: "Absent", NO_SHOW: "No show" };
const statusTone = (s: string) => (s === "BOARDED" ? "green" : s === "ALIGHTED" ? "blue" : s === "ABSENT" || s === "NO_SHOW" ? "amber" : "neutral") as "green" | "blue" | "amber" | "neutral";
const waiting = (p: DutyPassenger) => p.status === "ASSIGNED" || p.status === "SEAT_SELECTED";

export function RunSeatMapScreen({ tripId }: { tripId?: string }) {
  const q = useRunDuty(tripId ?? null);
  if (!tripId) {
    return (
      <Screen>
        <RunPicker purpose="seat map" />
      </Screen>
    );
  }
  return (
    <Screen onRefresh={() => q.refetch()}>
      <QueryState query={q} skeleton={<Skeleton lines={3} height={140} />}>
        {(duty) => (duty.trip?.id === tripId ? <SeatBody duty={duty} /> : <Alert tone="warning" title="Run not found">This run is not on today's list.</Alert>)}
      </QueryState>
    </Screen>
  );
}

function SeatBody({ duty }: { duty: CrewDuty }) {
  const trip = duty.trip!;
  const mark = useMarkAttendance(trip.id);
  const [view, setView] = useState<"SEATS" | "LIST">("SEATS");
  const [selected, setSelected] = useState<{ seat: string; rider: DutyPassenger | null } | null>(null);
  const [rider, setRider] = useState<DutyPassenger | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const bySeat = useMemo(() => new Map(duty.manifest.filter((p) => p.seat).map((p) => [p.seat!.toUpperCase(), p])), [duty.manifest]);
  const { rows } = useMemo(() => buildSeatRows({ capacity: trip.bus.capacity, seatLayout: trip.bus.seatLayout, totalRows: trip.bus.totalRows, seatMap: trip.bus.seatMap }), [trip.bus]);
  const boarded = duty.manifest.filter((p) => p.status === "BOARDED" || p.status === "ALIGHTED").length;

  const doMark = (p: DutyPassenger, status: "BOARDED" | "ABSENT", seat?: string) => {
    const go = () =>
      mark.mutate(
        { studentId: p.studentId, status, seat, method: seat ? "SEAT_MAP_SELECT" : "MANUAL_SELECT" },
        {
          onSuccess: () => {
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            setMsg({ ok: true, text: `${p.fullName} marked ${status === "BOARDED" ? `boarded${seat ? ` in seat ${seat}` : ""}` : "absent"}.` });
            setSelected(null);
            setRider(null);
          },
          onError: (e) => setMsg({ ok: false, text: e.message }),
        }
      );
    if (status === "ABSENT") {
      NativeAlert.alert(`Mark ${p.fullName} absent?`, "Their seat on this run is freed.", [
        { text: "Cancel", style: "cancel" },
        { text: "Mark absent", style: "destructive", onPress: go },
      ]);
    } else go();
  };

  return (
    <>
      <Stack.Screen options={{ title: `${busLabel(trip.bus.busNumber)} seats` }} />
      <Body>{[trip.shift?.name, trip.route?.name].filter(Boolean).join(" · ") || "Run"}</Body>
      <BadgeRow>
        <Badge tone="green">{`${boarded} on board`}</Badge>
        <Badge>{`${duty.manifest.filter(waiting).length} waiting`}</Badge>
        <Badge tone="amber">{`${duty.manifest.filter((p) => p.status === "ABSENT").length} absent`}</Badge>
        <Badge>{`${trip.bus.capacity} seats`}</Badge>
      </BadgeRow>
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: "SEATS", label: "Seat map" },
          { value: "LIST", label: `Passengers (${duty.manifest.length})` },
        ]}
      />
      {view === "SEATS" ? (
        <Card>
          <Muted>Front of the bus is at the top. Tap a seat.</Muted>
          <SeatLegend />
          <View style={{ gap: 6 }}>
            {rows.map((r) => (
              <View key={r.row} style={styles.seatRow}>
                {r.left.map((c) => (
                  <Seat key={c.code} cell={c} rider={bySeat.get(c.code)} onPress={() => setSelected({ seat: c.code, rider: bySeat.get(c.code) ?? null })} />
                ))}
                {r.middle ? (
                  <Seat cell={r.middle} rider={bySeat.get(r.middle.code)} onPress={() => setSelected({ seat: r.middle!.code, rider: bySeat.get(r.middle!.code) ?? null })} />
                ) : (
                  <View style={styles.aisle} />
                )}
                {r.right.map((c) => (
                  <Seat key={c.code} cell={c} rider={bySeat.get(c.code)} onPress={() => setSelected({ seat: c.code, rider: bySeat.get(c.code) ?? null })} />
                ))}
              </View>
            ))}
          </View>
        </Card>
      ) : (
        <PassengerList manifest={duty.manifest} onOpen={setRider} />
      )}

      <Sheet open={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? `Seat ${selected.seat}` : "Seat"}>
        {selected?.rider ? (
          <RiderActions p={selected.rider} busy={mark.isPending} onMark={doMark} />
        ) : selected ? (
          <FreeSeat seat={selected.seat} manifest={duty.manifest} busy={mark.isPending} onBoard={(p) => doMark(p, "BOARDED", selected.seat)} />
        ) : null}
      </Sheet>
      <Sheet open={Boolean(rider)} onClose={() => setRider(null)} title={rider?.fullName ?? "Passenger"}>
        {rider ? <RiderActions p={rider} busy={mark.isPending} onMark={doMark} /> : null}
      </Sheet>
    </>
  );
}

function Seat({ cell, rider, onPress }: { cell: SeatCell; rider?: DutyPassenger; onPress: () => void }) {
  const { colors } = useTheme();
  if (!cell.exists) return <View style={styles.seat} />;
  const on = rider && (rider.status === "BOARDED" || rider.status === "ALIGHTED");
  const absent = rider && rider.status === "ABSENT";
  const bg = on ? colors.successSoft : absent ? colors.warningSoft : rider ? colors.infoSoft : colors.card;
  const border = on ? colors.successBorder : absent ? colors.warningBorder : rider ? colors.infoBorder : colors.border;
  const state = on ? "boarded" : absent ? "absent" : rider ? "booked, waiting" : "free";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Seat ${cell.code}, ${state}${rider ? `, ${rider.fullName}` : ""}`}
      onPress={onPress}
      style={({ pressed }) => [styles.seat, styles.seatOn, { backgroundColor: bg, borderColor: border, opacity: pressed ? 0.8 : 1 }]}
    >
      <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>{cell.code}</Text>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
        {on ? "On" : absent ? "Absent" : rider ? rider.fullName.split(" ")[0] : "Free"}
      </Text>
    </Pressable>
  );
}

function SeatLegend() {
  const { colors } = useTheme();
  const item = (bg: string, border: string, label: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: bg, borderWidth: 1, borderColor: border }} />
      <Muted>{label}</Muted>
    </View>
  );
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {item(colors.successSoft, colors.successBorder, "On board")}
      {item(colors.infoSoft, colors.infoBorder, "Booked, waiting")}
      {item(colors.warningSoft, colors.warningBorder, "Absent")}
      {item(colors.card, colors.border, "Free")}
    </View>
  );
}

function PassengerList({ manifest, onOpen }: { manifest: DutyPassenger[]; onOpen: (p: DutyPassenger) => void }) {
  const { colors } = useTheme();
  const [filter, setFilter] = useState<"ALL" | "WAITING" | "BOARDED" | "ABSENT">("ALL");
  const [search, setSearch] = useState("");
  const shown = manifest.filter((p) => {
    if (filter === "WAITING" && !waiting(p)) return false;
    if (filter === "BOARDED" && !(p.status === "BOARDED" || p.status === "ALIGHTED")) return false;
    if (filter === "ABSENT" && p.status !== "ABSENT") return false;
    const q = search.trim().toLowerCase();
    return !q || [p.fullName, p.studentIdCode, p.boardingStopName, p.seat].some((v) => (v || "").toLowerCase().includes(q));
  });
  return (
    <>
      <ChipTabs
        label="Filter passengers"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "ALL", label: `All (${manifest.length})` },
          { value: "WAITING", label: `Waiting (${manifest.filter(waiting).length})` },
          { value: "BOARDED", label: `On board (${manifest.filter((p) => p.status === "BOARDED" || p.status === "ALIGHTED").length})` },
          { value: "ABSENT", label: `Absent (${manifest.filter((p) => p.status === "ABSENT").length})` },
        ]}
      />
      <Field label="Search passengers">
        <Input value={search} onChangeText={setSearch} placeholder="Name, ID, stop or seat" autoCorrect={false} autoCapitalize="none" />
      </Field>
      {shown.length === 0 ? (
        <Card>
          <EmptyState icon={<Users size={22} color={colors.mutedForeground} />} title="No passengers" description={manifest.length ? "Clear the search or pick another filter." : "Nobody is booked on this run yet."} />
        </Card>
      ) : (
        shown.map((p) => (
          <Pressable
            key={p.reservationId}
            accessibilityRole="button"
            accessibilityLabel={`${p.fullName}, ${STATUS_LABEL[p.status] ?? p.status}${p.seat ? `, seat ${p.seat}` : ""}`}
            onPress={() => onOpen(p)}
            style={({ pressed }) => [styles.rider, { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card }]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Body strong numberOfLines={1}>{`${p.fullName}${p.kind === "TEACHER" ? " (teacher)" : ""}`}</Body>
              <Muted numberOfLines={1}>{[p.studentIdCode, p.boardingStopName, p.seat ? `Seat ${p.seat}` : "No seat"].filter(Boolean).join(" · ")}</Muted>
            </View>
            <Badge tone={statusTone(p.status)}>{STATUS_LABEL[p.status] ?? p.status}</Badge>
          </Pressable>
        ))
      )}
    </>
  );
}

function RiderActions({ p, busy, onMark }: { p: DutyPassenger; busy: boolean; onMark: (p: DutyPassenger, s: "BOARDED" | "ABSENT", seat?: string) => void }) {
  const { colors } = useTheme();
  const teacher = p.kind === "TEACHER";
  return (
    <>
      <Body strong>{`${p.fullName}${teacher ? " (teacher)" : ""}`}</Body>
      <BadgeRow>
        <Badge tone={statusTone(p.status)}>{STATUS_LABEL[p.status] ?? p.status}</Badge>
        {p.seat ? <Badge tone="blue">{`Seat ${p.seat}`}</Badge> : <Badge>No seat</Badge>}
      </BadgeRow>
      <Muted>{[p.studentIdCode && `ID ${p.studentIdCode}`, p.className, p.boardingStopName && `Stop: ${p.boardingStopName}`].filter(Boolean).join(" · ")}</Muted>
      {p.boardedAt ? <Muted>{`Boarded ${timeIst(p.boardedAt)}`}</Muted> : null}
      {p.phone ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <IconButton label={`Call ${p.fullName}`} icon={<Phone size={18} color={colors.primary} />} onPress={() => void Linking.openURL(`tel:${p.phone}`)} />
          <Body>{p.phone}</Body>
        </View>
      ) : null}
      {teacher ? (
        <Muted>Teachers are seated here; their boarding is not marked by the crew.</Muted>
      ) : (
        <View style={{ gap: 8 }}>
          {p.status !== "BOARDED" ? <Button variant="success" size="lg" label="Mark boarded" loading={busy} onPress={() => onMark(p, "BOARDED", p.seat || undefined)} /> : null}
          {p.status !== "ABSENT" ? <Button variant="danger" label="Mark absent" disabled={busy} onPress={() => onMark(p, "ABSENT")} /> : null}
        </View>
      )}
    </>
  );
}

function FreeSeat({ seat, manifest, busy, onBoard }: { seat: string; manifest: DutyPassenger[]; busy: boolean; onBoard: (p: DutyPassenger) => void }) {
  const candidates = manifest.filter((p) => waiting(p) && p.kind === "STUDENT");
  return (
    <>
      <Body>{`Seat ${seat} is free. Board a waiting rider into it:`}</Body>
      {candidates.length === 0 ? <Muted>Nobody is waiting on this run.</Muted> : null}
      {candidates.map((p) => (
        <Button key={p.reservationId} variant="secondary" label={`${p.fullName}${p.seat ? ` (booked ${p.seat})` : ""}`} disabled={busy} onPress={() => onBoard(p)} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  seatRow: { flexDirection: "row", gap: 6, justifyContent: "center" },
  seat: { flex: 1, maxWidth: 72, minHeight: 52 },
  seatOn: { borderWidth: 1, borderRadius: RADII.control, alignItems: "center", justifyContent: "center", paddingHorizontal: 2 },
  aisle: { width: 18 },
  rider: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: RADII.card, padding: 12, minHeight: 56 },
});
