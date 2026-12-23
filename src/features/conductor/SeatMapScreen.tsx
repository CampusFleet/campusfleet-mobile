/**
 * /conductor/seat-map (platform SeatMapTab + SeatInspectorModal): the bus floor plan from its saved seat map,
 * who sits where, and students on the chart without a seat. Tap a student under "No seat yet", then a free seat,
 * to board them there (POST /api/crew/attendance with `seat`, method SEAT_MAP_SELECT; queued offline).
 */
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CheckCircle2, CircleUser, DoorOpen, GraduationCap, LayoutGrid, QrCode, User, Users } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { Avatar } from "@/features/crew/components/Avatar";
import { CallButton, NoTrip } from "@/features/crew/components/CrewCards";
import { Sheet } from "@/features/crew/components/Sheet";
import { toast } from "@/features/crew/components/Toast";
import { busLabel, type Rider } from "@/features/crew/derive";
import { OutboxBanner } from "./components/OutboxBanner";
import { seatModel, type SeatView } from "./seats";
import { useConductor } from "./useConductor";

export function SeatMapScreen() {
  const { duty } = useConductor();
  return (
    <Screen onRefresh={() => duty.refetch()}>
      <QueryState query={duty}>{(d) => (d.trip ? <SeatMap /> : <NoTrip duty={d} role="conductor" what="The seat map appears here once you have a trip for today." />)}</QueryState>
    </Screen>
  );
}

function SeatMap() {
  const { duty, riders, counts, outbox } = useConductor();
  const { colors } = useTheme();
  const router = useRouter();
  const to = usePortalHref();
  const trip = duty.data!.trip!;
  const model = useMemo(() => seatModel(trip, riders), [trip, riders]);
  const waiting = useMemo(() => riders.filter((r) => r.isUnseated && !r.isBoarded), [riders]);
  const [picked, setPicked] = useState<Rider | null>(null);
  const [selected, setSelected] = useState<SeatView | null>(null);
  const [busy, setBusy] = useState(false);

  const board = async (r: Rider, seat?: string) => {
    setBusy(true);
    const res = await outbox.mark({ tripId: trip.id, studentId: r.studentId, studentName: r.fullName, status: "BOARDED", method: "SEAT_MAP_SELECT", ...(seat ? { seat } : {}) });
    setBusy(false);
    if (!res.ok) {
      toast(res.error, "error");
      return false;
    }
    toast(res.queued ? `Saved offline: ${r.fullName} boarded${seat ? ` · Seat ${seat}` : ""}.` : `${r.fullName} boarded${seat ? ` · Seat ${seat}` : ""}`, res.queued ? "info" : "success");
    return true;
  };

  const onSeat = async (s: SeatView) => {
    if (picked && !s.rider) {
      if (await board(picked, s.code)) setPicked(null);
      return;
    }
    setSelected(s);
  };

  const tone = (s: SeatView) =>
    s.state === "BOARDED"
      ? { bg: colors.success, border: colors.success, fg: "#ffffff", Icon: CheckCircle2 }
      : s.state === "AWAITING"
        ? { bg: colors.primary, border: colors.primary, fg: colors.primaryForeground, Icon: User }
        : s.state === "TEACHER"
          ? { bg: colors.infoSoft, border: colors.infoBorder, fg: colors.info, Icon: GraduationCap }
          : { bg: colors.card, border: colors.border, fg: colors.mutedForeground, Icon: null };

  const seatButton = (s: SeatView | null, key: string) => {
    if (!s) return <View key={key} style={styles.seatSlot} />;
    const t = tone(s);
    const name = s.rider?.fullName;
    const label =
      s.state === "BOARDED" ? `Seat ${s.code}: boarded by ${name}` : s.state === "AWAITING" ? `Seat ${s.code}: reserved for ${name}` : s.state === "TEACHER" ? `Seat ${s.code}: teacher seat` : `Seat ${s.code}: free`;
    const target = Boolean(picked) && !s.rider;
    return (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={target ? `Boards ${picked!.fullName} on this seat` : undefined}
        disabled={busy}
        onPress={() => void onSeat(s)}
        style={({ pressed }) => [
          styles.seatSlot,
          styles.seat,
          { backgroundColor: t.bg, borderColor: target ? colors.warning : t.border, borderWidth: target ? 2 : 1, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <View style={styles.seatTop}>
          {t.Icon ? <t.Icon size={12} color={t.fg} /> : null}
          <Text style={[styles.seatCode, { color: t.fg }]}>{s.code}</Text>
        </View>
        {name ? (
          <Text style={[styles.seatName, { color: t.fg }]} numberOfLines={1}>
            {name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
          </Text>
        ) : null}
      </Pressable>
    );
  };

  const legend = [
    { label: `Boarded (${counts.boarded})`, s: { code: "", state: "BOARDED", rider: null } as SeatView },
    { label: `Awaiting (${counts.outside})`, s: { code: "", state: "AWAITING", rider: null } as SeatView },
    { label: `Teacher (${model.teacherSeats})`, s: { code: "", state: "TEACHER", rider: null } as SeatView },
    { label: "Free", s: { code: "", state: "FREE", rider: null } as SeatView },
  ];

  return (
    <>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground }]}>Seat map</Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{`${busLabel(trip)}. Tap a seat to see who sits there or to board a student.`}</Text>
      </View>

      <View style={styles.legend} accessibilityLabel="Seat colours">
        {legend.map(({ label, s }) => {
          const t = tone(s);
          return (
            <View key={label} style={styles.legendItem}>
              <View style={[styles.legendSwatch, { backgroundColor: t.bg, borderColor: t.border }]}>{t.Icon ? <t.Icon size={11} color={t.fg} /> : null}</View>
              <Text style={[TYPE.label, { color: colors.foreground }]}>{label}</Text>
            </View>
          );
        })}
      </View>

      <OutboxBanner />

      {waiting.length > 0 ? (
        <Card style={{ backgroundColor: colors.warningSoft, borderColor: colors.warningBorder }}>
          <View style={styles.waitHead}>
            <Users size={18} color={colors.warning} />
            <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]}>{`No seat yet (${waiting.length})`}</Text>
            {picked ? <Button variant="secondary" label="Cancel" onPress={() => setPicked(null)} /> : null}
          </View>
          <Text accessibilityLiveRegion="polite" style={[TYPE.body, { color: colors.mutedForeground }]}>
            {picked ? `Now tap a free seat to board ${picked.fullName} there.` : "Tap a student, then tap a free seat to board them."}
          </Text>
          {waiting.map((p) => {
            const on = picked?.studentId === p.studentId;
            return (
              <Pressable
                key={p.studentId}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setPicked(on ? null : p)}
                style={[styles.waitRow, on ? { backgroundColor: colors.primary, borderColor: colors.primary } : { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Avatar url={p.photoUrl} name={p.fullName} size={40} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[TYPE.bodyStrong, { color: on ? colors.primaryForeground : colors.foreground }]} numberOfLines={1}>{p.fullName}</Text>
                  <Text style={[TYPE.label, { color: on ? colors.primaryForeground : colors.mutedForeground }]} numberOfLines={1}>
                    {[p.studentIdCode, p.boardingStopName].filter(Boolean).join(" · ") || "Stop not set"}
                  </Text>
                </View>
                {on ? <CheckCircle2 size={20} color={colors.primaryForeground} /> : null}
              </Pressable>
            );
          })}
        </Card>
      ) : null}

      <Card style={{ maxWidth: 460, width: "100%", alignSelf: "center" }}>
        <View style={styles.front}>
          <View style={[styles.frontTag, { backgroundColor: colors.subtle }]}>
            <DoorOpen size={16} color={colors.mutedForeground} />
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Front door</Text>
          </View>
          <View style={[styles.frontTag, { backgroundColor: colors.subtle }]}>
            <CircleUser size={16} color={colors.mutedForeground} />
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Driver</Text>
          </View>
        </View>
        {model.rows.length === 0 ? (
          <EmptyState icon={<LayoutGrid size={24} color={colors.mutedForeground} />} title="No seat layout" description="This bus has no seats set up yet. Ask the transport office to add the layout." />
        ) : (
          model.rows.map((row) => (
            <View key={row.row} style={styles.seatRow}>
              {row.left.map((s, i) => seatButton(s, `l${row.row}-${i}`))}
              {row.middle ? seatButton(row.middle, `m${row.row}`) : <View style={styles.aisle}><View style={[styles.aisleLine, { backgroundColor: colors.border }]} /></View>}
              {row.right.map((s, i) => seatButton(s, `r${row.row}-${i}`))}
            </View>
          ))
        )}
        <Text style={[TYPE.label, { color: colors.mutedForeground, textAlign: "center" }]}>Back of the bus</Text>
      </Card>

      <SeatSheet
        seat={selected}
        waiting={waiting}
        busy={busy}
        onClose={() => setSelected(null)}
        onBoard={async (r, seat) => {
          if (await board(r, seat)) setSelected(null);
        }}
        onScan={() => {
          setSelected(null);
          router.push(to("scanner"));
        }}
      />
    </>
  );
}

function SeatSheet({
  seat,
  waiting,
  busy,
  onClose,
  onBoard,
  onScan,
}: {
  seat: SeatView | null;
  waiting: Rider[];
  busy: boolean;
  onClose: () => void;
  onBoard: (r: Rider, seat?: string) => void;
  onScan: () => void;
}) {
  const { colors } = useTheme();
  const r = seat?.rider ?? null;
  return (
    <Sheet
      open={Boolean(seat)}
      onClose={onClose}
      title={seat ? `Seat ${seat.code}` : "Seat"}
      footer={
        seat ? (
          r ? (
            !r.isBoarded ? <Button variant="success" size="lg" block label="Mark boarded" icon={<CheckCircle2 size={20} color="#fff" />} loading={busy} onPress={() => onBoard(r)} /> : null
          ) : (
            <Button size="lg" block label="Scan a pass" icon={<QrCode size={20} color={colors.primaryForeground} />} onPress={onScan} />
          )
        ) : null
      }
    >
      {seat && r ? (
        <>
          <View style={styles.sheetRider}>
            <Avatar url={r.photoUrl} name={r.fullName} size={64} tall warnMissing />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{r.fullName || "Name not set"}</Text>
              {r.studentIdCode ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{`ID ${r.studentIdCode}`}</Text> : null}
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{r.boardingStopName || "Stop not set"}</Text>
              {r.kind === "TEACHER" ? <Badge tone="blue">Teacher</Badge> : null}
            </View>
            <CallButton phone={r.phone} name={r.fullName} />
          </View>
          {r.isBoarded ? <Alert tone="success" title="On board">This passenger has been checked.</Alert> : <Badge tone="blue">Not boarded yet</Badge>}
        </>
      ) : seat ? (
        <>
          <Alert tone="info" title={seat.state === "TEACHER" ? "Teacher seat, free" : "Free seat"}>Nobody has this seat on this trip.</Alert>
          {waiting.length > 0 ? (
            <>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Give it to a student without a seat</Text>
              {waiting.slice(0, 6).map((w) => (
                <Button key={w.studentId} variant="secondary" block label={`${w.fullName} · board here`} disabled={busy} onPress={() => onBoard(w, seat.code)} />
              ))}
            </>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.md },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 20, height: 20, borderRadius: 6, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  waitHead: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  waitRow: { flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.sm, borderRadius: RADII.control, borderWidth: 1, minHeight: 56 },
  front: { flexDirection: "row", justifyContent: "space-between" },
  frontTag: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, minHeight: 32, borderRadius: 8 },
  seatRow: { flexDirection: "row", gap: 6, alignItems: "center" },
  seatSlot: { flex: 1, minHeight: 48 },
  seat: { borderRadius: RADII.control, alignItems: "center", justifyContent: "center", padding: 2 },
  seatTop: { flexDirection: "row", alignItems: "center", gap: 2 },
  seatCode: { fontSize: 12, fontWeight: "700" },
  seatName: { fontSize: 12, fontWeight: "500" },
  aisle: { flex: 1, minHeight: 48, alignItems: "center" },
  aisleLine: { width: 1, flex: 1 },
  sheetRider: { flexDirection: "row", gap: SPACING.md, alignItems: "center" },
});
