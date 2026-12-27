/**
 * /conductor/manifest: every rider on this run with photo, stop and status (platform ManifestTab.tsx).
 * Board / Absent / Undo → POST /api/crew/attendance; offline the mark is queued (features/crew/outbox.ts).
 * On top: "Card already used on this trip" RFID warnings (components/RfidWarnings, platform docs/STUDENT_TRUST.md).
 */
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CheckCircle2, CloudOff, QrCode, RotateCcw, Users, X } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useOccupancy } from "@/features/crew/api";
import { Avatar } from "@/features/crew/components/Avatar";
import { Chips } from "@/features/crew/components/Chips";
import { CallButton, LoadBar, NoTrip, PastStopAlerts, StatGrid } from "@/features/crew/components/CrewCards";
import { RollCallCard } from "@/features/crew/components/RollCallCard";
import { toast } from "@/features/crew/components/Toast";
import { boardedVia, busLabel, clock, hhmm, searchRiders, stopSummaries, type Rider } from "@/features/crew/derive";
import { DepartureAlarm } from "./components/DepartureAlarm";
import { OutboxBanner } from "./components/OutboxBanner";
import { RfidWarnings } from "./components/RfidWarnings";
import { useConductor } from "./useConductor";

type StatusFilter = "ALL" | "AWAITING" | "BOARDED" | "ROAMING";

export function ManifestScreen() {
  const { duty } = useConductor();
  return (
    <Screen onRefresh={() => duty.refetch()}>
      <QueryState query={duty}>
        {(d) => (d.trip ? <Manifest /> : <NoTrip duty={d} role="conductor" what="The manifest appears here once you have a trip for today." />)}
      </QueryState>
    </Screen>
  );
}

function Manifest() {
  const { duty, riders, counts, outbox } = useConductor();
  const { colors } = useTheme();
  const router = useRouter();
  const to = usePortalHref();
  const d = duty.data!;
  const trip = d.trip!;
  const occupancy = useOccupancy(trip.bus.id);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [stop, setStop] = useState("ALL");
  const [busy, setBusy] = useState<string | null>(null);

  const stops = useMemo(() => stopSummaries(riders), [riders]);
  const filtered = useMemo(
    () =>
      searchRiders(riders, query).filter((r) => {
        if (stop !== "ALL" && r.boardingStopId !== stop) return false;
        if (status === "BOARDED") return r.isBoarded;
        if (status === "AWAITING") return !r.isBoarded && !r.isAbsent;
        if (status === "ROAMING") return r.roamingStatus === "ROAMING";
        return true;
      }),
    [riders, query, stop, status]
  );
  const capacity = trip.bus.capacity || 0;
  const pct = capacity ? Math.min(100, Math.round((counts.boarded / capacity) * 100)) : null;
  const load = pct == null ? null : pct >= 90 ? { tone: "red" as const, label: "Full" } : pct >= 70 ? { tone: "amber" as const, label: "Busy" } : { tone: "green" as const, label: "Normal" };
  const filtersOn = stop !== "ALL" || status !== "ALL" || Boolean(query);

  const mark = async (r: Rider, next: "BOARDED" | "ABSENT") => {
    setBusy(r.studentId);
    const res = await outbox.mark({ tripId: trip.id, studentId: r.studentId, studentName: r.fullName, status: next });
    setBusy(null);
    if (!res.ok) return toast(res.error, "error");
    toast(
      res.queued
        ? `Saved offline: ${r.fullName} marked ${next === "BOARDED" ? "boarded" : "absent"}.`
        : next === "BOARDED"
          ? `${r.fullName} boarded${r.seat ? ` · Seat ${r.seat}` : ""}`
          : `${r.fullName} marked absent`,
      next === "BOARDED" && !res.queued ? "success" : "info"
    );
  };

  return (
    <>
      <RfidWarnings busId={trip.bus.id} />
      <View style={{ gap: SPACING.xs }}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground, flex: 1 }]}>Passenger manifest</Text>
          {load ? <Badge tone={load.tone}>{load.label}</Badge> : null}
        </View>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
          {[busLabel(trip), trip.route?.name || "Route not set", trip.shift?.name, trip.shift?.startTime ? `Departs ${hhmm(trip.shift.startTime)}` : null].filter(Boolean).join(" · ")}
        </Text>
      </View>

      {occupancy.data ? (
        <StatGrid
          items={[
            { label: "On board (cameras)", value: occupancy.data.onboard },
            { label: "Stepped out", value: occupancy.data.roaming },
            { label: "Unregistered", value: occupancy.data.unregisteredOnboard, tone: occupancy.data.unregisteredOnboard > 0 ? "danger" : "default" },
          ]}
        />
      ) : null}

      <PastStopAlerts alerts={d.pastStopAlerts} />

      <StatGrid
        items={[
          { label: pct != null ? `Boarded · ${pct}% of seats` : "Boarded", value: `${counts.boarded} / ${counts.total}`, tone: "success" },
          { label: "Awaiting", value: counts.outside },
          { label: "Absent", value: counts.absent },
          { label: trip.bus.registrationNo ? `Seats · ${trip.bus.registrationNo}` : "Seats", value: capacity || "Not set" },
        ]}
      />
      {pct != null ? <LoadBar pct={pct} label={`${pct}% of seats taken`} /> : null}

      <OutboxBanner />

      {d.departureAlert ? (
        <Alert tone="danger" title="Departure alarm is ringing">
          {`${counts.onboardConfirmed} in the bus · ${counts.running} running (2 min hold) · ${counts.outside} not back`}
        </Alert>
      ) : null}

      <View style={styles.pair}>
        <Button variant="secondary" size="lg" style={{ flex: 1 }} label="Scan pass" icon={<QrCode size={20} color={colors.foreground} />} onPress={() => router.push(to("scanner"))} />
        <DepartureAlarm duty={d} counts={counts} variant="button" />
      </View>

      {trip.status !== "COMPLETED" ? <RollCallCard tripId={trip.id} /> : null}

      {stops.length > 0 ? (
        <Chips
          label="Filter by stop"
          value={stop}
          onChange={setStop}
          options={[{ value: "ALL", label: `All stops (${riders.length})` }, ...stops.map((s) => ({ value: s.id, label: `${s.name} ${s.boarded}/${s.total}` }))]}
        />
      ) : null}

      <Card>
        <Chips<StatusFilter>
          label="Filter by status"
          value={status}
          onChange={setStatus}
          options={[
            { value: "ALL", label: `All (${riders.length})` },
            { value: "AWAITING", label: `Awaiting (${counts.outside})` },
            { value: "BOARDED", label: `Boarded (${counts.boarded})` },
            { value: "ROAMING", label: `Roaming (${counts.roaming})` },
          ]}
        />
        <Field label="Search passengers">
          <View>
            <Input value={query} onChangeText={setQuery} placeholder="Name, ID, seat or stop" autoCorrect={false} autoCapitalize="none" returnKeyType="search" style={{ paddingRight: 52 }} />
            {query ? (
              <IconButton label="Clear search" variant="ghost" icon={<X size={18} color={colors.mutedForeground} />} onPress={() => setQuery("")} style={styles.clear} />
            ) : null}
          </View>
        </Field>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Users size={24} color={colors.mutedForeground} />}
            title="No passengers"
            description={filtersOn ? "Nobody matches these filters." : "Nobody is on this run yet."}
            action={
              filtersOn ? (
                <Button
                  variant="secondary"
                  label="Clear filters"
                  onPress={() => {
                    setStop("ALL");
                    setStatus("ALL");
                    setQuery("");
                  }}
                />
              ) : undefined
            }
          />
        ) : (
          filtered.map((r) => <RiderRow key={r.reservationId} r={r} busy={busy === r.studentId} onMark={mark} />)
        )}
      </Card>
    </>
  );
}

function RiderRow({ r, busy, onMark }: { r: Rider; busy: boolean; onMark: (r: Rider, s: "BOARDED" | "ABSENT") => void }) {
  const { colors } = useTheme();
  const seat = r.seat || (r.isBoarded ? "On board" : "No seat");
  return (
    <View
      style={[
        styles.rider,
        { borderColor: r.isBoarded ? colors.successBorder : colors.border, backgroundColor: r.isBoarded ? colors.successSoft : colors.card, opacity: r.isAbsent ? 0.75 : 1 },
      ]}
    >
      <View style={styles.riderTop}>
        <View
          accessibilityLabel={`Seat ${seat}`}
          style={[styles.seat, { backgroundColor: r.isBoarded ? colors.success : colors.brandSoft }]}
        >
          <Text style={[TYPE.labelStrong, { color: r.isBoarded ? "#ffffff" : colors.brandText, textAlign: "center" }]} numberOfLines={2}>{seat}</Text>
        </View>
        <Avatar url={r.photoUrl} name={r.fullName} warnMissing />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={styles.nameRow}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground, flexShrink: 1 }]} numberOfLines={1}>{r.fullName || "Name not set"}</Text>
            {r.kind === "TEACHER" ? <Badge tone="blue">Teacher</Badge> : null}
            {r.status === "ALIGHTED" ? <Badge tone="green">Alighted</Badge> : null}
            {!r.isBoarded && r.roamingStatus === "RUNNING_TO_BUS" ? <Badge tone="amber">Running</Badge> : null}
            {!r.isBoarded && r.roamingStatus === "ROAMING" ? <Badge>Roaming</Badge> : null}
            {r.isAbsent ? <Badge>Absent</Badge> : null}
          </View>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={2}>
            {[r.studentIdCode, r.boardingStopName || "Stop not set", r.className].filter(Boolean).join(" · ")}
          </Text>
          {r.boardedAt ? (
            <Text style={[TYPE.labelStrong, { color: colors.success }]} numberOfLines={1}>
              {`Boarded ${clock(r.boardedAt)}${r.unlockedBy ? ` · ${boardedVia(r.unlockedBy)}` : ""}`}
            </Text>
          ) : null}
          {r.queued ? (
            <View style={styles.nameRow}>
              <CloudOff size={13} color={colors.warning} />
              <Text style={[TYPE.labelStrong, { color: colors.warning }]}>Saved offline, not sent yet</Text>
            </View>
          ) : null}
        </View>
      </View>
      <View style={styles.actions}>
        <CallButton phone={r.phone} name={r.fullName} />
        {r.isBoarded ? (
          <>
            <View style={[styles.boardedPill, { backgroundColor: colors.successSoft, borderColor: colors.successBorder }]}>
              <CheckCircle2 size={16} color={colors.success} />
              <Text style={[TYPE.bodyStrong, { color: colors.success }]}>Boarded</Text>
            </View>
            <IconButton label={`Undo, mark ${r.fullName} not boarded`} icon={<RotateCcw size={18} color={colors.foreground} />} disabled={busy} onPress={() => onMark(r, "ABSENT")} />
          </>
        ) : (
          <>
            <Button variant="success" style={{ flex: 1 }} label="Board" icon={<CheckCircle2 size={16} color="#fff" />} loading={busy} onPress={() => onMark(r, "BOARDED")} />
            <Button variant="secondary" label="Absent" disabled={busy || r.isAbsent} onPress={() => onMark(r, "ABSENT")} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  pair: { flexDirection: "row", gap: SPACING.sm },
  clear: { position: "absolute", right: 2, top: 1 },
  rider: { borderWidth: 1, borderRadius: RADII.control, padding: SPACING.md, gap: SPACING.sm },
  riderTop: { flexDirection: "row", gap: SPACING.md, alignItems: "center" },
  seat: { width: 48, height: 48, borderRadius: RADII.control, alignItems: "center", justifyContent: "center", padding: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  actions: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, justifyContent: "flex-end" },
  boardedPill: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: RADII.control, borderWidth: 1 },
});
