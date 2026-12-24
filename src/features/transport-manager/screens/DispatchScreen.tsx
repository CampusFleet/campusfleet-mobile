/**
 * /transport-manager/trips: the dispatch board (web DispatchBoard). Every run of a day by shift, with bus,
 * driver and conductor pickers; add a run; cancel a run. The server (Postgres functions) refuses a bus or
 * person on two runs at once and its message is shown as-is.
 */
import { useMemo, useState } from "react";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, Plus, X } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, IconButton, QueryState, Screen, SectionTitle, Skeleton, WithInfo } from "@/components/ui";
import { RADII } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useDispatchAction, useDispatchBoard, type DispatchActionBody } from "../api";
import { BadgeRow, Body, ChipTabs, Muted, PickerField, Sheet } from "../components/kit";
import { busLabel, dateLabel, otherRunsFor, runStatusLabel, runStatusTone, shiftDate, todayIst } from "../format";
import type { DispatchBoard, FleetRun } from "../schemas";

type Draft = { busId: number | null; driverId: string; conductorId: string };

export function DispatchScreen() {
  const { colors } = useTheme();
  const [date, setDate] = useState(todayIst());
  const q = useDispatchBoard(date);
  return (
    <Screen onRefresh={() => q.refetch()}>
      <View style={styles.dateRow}>
        <IconButton label="Previous day" icon={<ChevronLeft size={20} color={colors.foreground} />} onPress={() => setDate(shiftDate(date, -1))} />
        <View style={{ flex: 1, alignItems: "center" }}>
          <Body strong>{dateLabel(date)}</Body>
          <Muted>{date === todayIst() ? "Today" : date}</Muted>
        </View>
        <IconButton label="Next day" icon={<ChevronRight size={20} color={colors.foreground} />} onPress={() => setDate(shiftDate(date, 1))} />
      </View>
      {date !== todayIst() ? <Button variant="ghost" label="Back to today" onPress={() => setDate(todayIst())} /> : null}
      <QueryState query={q} skeleton={<Skeleton lines={3} height={160} />}>
        {(board) => <Board key={board.date} board={board} />}
      </QueryState>
    </Screen>
  );
}

function Board({ board }: { board: DispatchBoard }) {
  const { colors } = useTheme();
  const action = useDispatchAction();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [shiftId, setShiftId] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const groups = useMemo(() => {
    const byShift = new Map<string, FleetRun[]>();
    for (const r of board.runs) {
      const k = r.shiftId || "none";
      byShift.set(k, [...(byShift.get(k) || []), r]);
    }
    return board.shifts
      .map((s) => ({ shift: s, runs: (byShift.get(s.id) || []).sort((a, b) => (a.bus ? 1 : 0) - (b.bus ? 1 : 0)) }))
      .filter((g) => g.runs.length > 0);
  }, [board]);
  const nowHm = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(11, 16);
  const defaultShift =
    groups.find((g) => g.runs.some((r) => r.status === "IN_PROGRESS"))?.shift.id || groups.find((g) => (g.shift.end || "99:99") > nowHm)?.shift.id || groups[0]?.shift.id || "";
  const activeShift = groups.some((g) => g.shift.id === shiftId) ? shiftId : defaultShift;
  const visible = groups.filter((g) => g.shift.id === activeShift);
  const needBus = board.runs.filter((r) => !r.bus && r.status !== "COMPLETED").length;
  const noCrew = board.runs.filter((r) => r.bus && (!r.driverId || !r.conductorId) && r.status !== "COMPLETED").length;

  const post = (body: DispatchActionBody, key: string, after?: () => void) => {
    setSavingKey(key);
    setMsg(null);
    action.mutate(body, {
      onSuccess: (d) => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setMsg({ ok: true, text: d.reseated ? `Saved. ${d.reseated} riders will get seats on the new bus.` : "Saved." });
        if (body.action === "UPDATE") setDrafts((x) => { const n = { ...x }; delete n[body.tripId]; return n; });
        after?.();
      },
      onError: (e) => setMsg({ ok: false, text: e.message }),
      onSettled: () => setSavingKey(null),
    });
  };

  const cancelRun = (r: FleetRun) =>
    NativeAlert.alert(
      "Cancel this run?",
      `Replacing a broken-down bus? Choose "Keep it" and change the bus on this run instead, so riders stay on it.\n\n${
        r.riders.assigned
          ? `${r.riders.assigned} riders will be moved to another run on this route and shift if there is one. Otherwise they lose their seat and are told.`
          : "No riders are on this run yet."
      } This cannot be undone.`,
      [
        { text: "Keep it", style: "cancel" },
        { text: "Cancel run", style: "destructive", onPress: () => post({ action: "CANCEL", tripId: r.tripId }, `cancel-${r.tripId}`) },
      ]
    );

  const busOptions = [{ value: "", label: "No bus" }, ...board.buses.map((b) => ({ value: String(b.id), label: `${busLabel(b.number)}${b.capacity ? ` · ${b.capacity} seats` : ""}` }))];
  const driverOptions = [{ value: "", label: "No driver" }, ...board.drivers.map((s) => ({ value: s.id, label: s.name }))];
  const conductorOptions = [{ value: "", label: "No conductor" }, ...board.conductors.map((s) => ({ value: s.id, label: `${s.name}${s.role === "driver" ? " (driver)" : ""}` }))];

  return (
    <>
      <Button label="Add run" icon={<Plus size={18} color={colors.primaryForeground} />} onPress={() => setAdding(true)} />
      {needBus > 0 || noCrew > 0 ? (
        <Alert tone="warning" title="Some runs are not ready">
          {`${needBus > 0 ? `${needBus} run${needBus > 1 ? "s" : ""} need a bus. ` : ""}${noCrew > 0 ? `${noCrew} run${noCrew > 1 ? "s" : ""} miss a driver or conductor.` : ""}`}
        </Alert>
      ) : null}
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      {groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarDays size={22} color={colors.mutedForeground} />}
            title="No runs on this day"
            description="Runs are created by the nightly rollover from class timetables. Add one by hand if needed."
          />
        </Card>
      ) : (
        <ChipTabs<string>
          label="Shifts"
          value={activeShift}
          onChange={setShiftId}
          options={groups.map((g) => ({ value: g.shift.id, label: `${g.shift.start ? `${g.shift.start} ` : ""}${g.shift.name} (${g.runs.length})` }))}
        />
      )}
      <WithInfo label="Today's trips" info={{ text: "A bus's regular driver, conductor and route are set by the transport admin." }}>
        <Muted>Changes here apply to this run only.</Muted>
      </WithInfo>
      {visible.map(({ shift, runs }) => (
        <View key={shift.id} style={{ gap: 12 }}>
          <SectionTitle>{`${shift.start ? `${shift.start} · ` : ""}${shift.name}${shift.direction === "HOME_TO_CAMPUS" ? " · To campus" : shift.direction === "CAMPUS_TO_HOME" ? " · From campus" : ""}`}</SectionTitle>
          {runs.map((r) => {
            const d = drafts[r.tripId] || { busId: r.bus?.id ?? null, driverId: r.driverId || "", conductorId: r.conductorId || "" };
            const dirty = d.busId !== (r.bus?.id ?? null) || d.driverId !== (r.driverId || "") || d.conductorId !== (r.conductorId || "");
            const locked = r.status === "COMPLETED";
            const set = (patch: Partial<Draft>) => setDrafts((x) => ({ ...x, [r.tripId]: { ...d, ...patch } }));
            return (
              <Card key={r.tripId}>
                <View style={styles.head}>
                  <Body strong numberOfLines={2}>{r.routeName || "Route not set"}</Body>
                </View>
                <BadgeRow>
                  <Badge tone={runStatusTone(r.status)} dot={r.status === "IN_PROGRESS"}>{runStatusLabel(r.status)}</Badge>
                  {!r.bus ? <Badge tone="amber">Needs a bus</Badge> : null}
                  <Muted>{`${r.riders.assigned} riders${r.riders.boarded ? ` · ${r.riders.boarded} on board` : ""}`}</Muted>
                </BadgeRow>
                <PickerField
                  label="Bus"
                  value={d.busId == null ? "" : String(d.busId)}
                  options={busOptions}
                  disabled={locked || r.status === "IN_PROGRESS"}
                  hint={r.status === "IN_PROGRESS" ? "Locked while running" : undefined}
                  onChange={(v) => set({ busId: v ? Number(v) : null })}
                />
                <PickerField label="Driver" value={d.driverId} options={driverOptions} disabled={locked} onChange={(v) => set({ driverId: v })} />
                <PickerField label="Conductor" value={d.conductorId} options={conductorOptions} disabled={locked} onChange={(v) => set({ conductorId: v })} />
                {([["Driver", d.driverId], ["Conductor", d.conductorId]] as const).map(([label, id]) => {
                  const other = otherRunsFor(board.runs, id, r.tripId);
                  return other.length ? (
                    <View key={label} style={styles.warn}>
                      <AlertTriangle size={14} color={colors.warning} />
                      <Muted>{`${label} is also on ${other.join(", ")} today.`}</Muted>
                    </View>
                  ) : null;
                })}
                {!locked ? (
                  <View style={styles.actions}>
                    <Button
                      label="Save"
                      disabled={!dirty}
                      loading={savingKey === r.tripId}
                      onPress={() => post({ action: "UPDATE", tripId: r.tripId, busId: d.busId, driverId: d.driverId || null, conductorId: d.conductorId || null }, r.tripId)}
                    />
                    {dirty ? <Button variant="ghost" label="Undo" onPress={() => setDrafts((x) => { const n = { ...x }; delete n[r.tripId]; return n; })} /> : null}
                    {r.status === "SCHEDULED" || r.status === "DELAYED" ? (
                      <Button variant="danger" label="Cancel run" icon={<X size={16} color={colors.danger} />} loading={savingKey === `cancel-${r.tripId}`} onPress={() => cancelRun(r)} />
                    ) : null}
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
      ))}
      <AddRunSheet
        open={adding}
        board={board}
        saving={savingKey === "add"}
        onClose={() => setAdding(false)}
        onSave={(body) => post({ action: "ADD", date: board.date, ...body }, "add", () => setAdding(false))}
        error={adding && msg && !msg.ok ? msg.text : null}
      />
    </>
  );
}

function AddRunSheet({
  open,
  board,
  onClose,
  onSave,
  saving,
  error,
}: {
  open: boolean;
  board: DispatchBoard;
  onClose: () => void;
  onSave: (b: { routeId: string; shiftId: string; busId: number | null; driverId: string | null; conductorId: string | null }) => void;
  saving: boolean;
  error: string | null;
}) {
  const [routeId, setRouteId] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [busId, setBusId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [conductorId, setConductorId] = useState("");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add a run"
      footer={
        <Button
          size="lg"
          label="Add run"
          disabled={!routeId || !shiftId}
          loading={saving}
          onPress={() => onSave({ routeId, shiftId, busId: busId ? Number(busId) : null, driverId: driverId || null, conductorId: conductorId || null })}
        />
      }
    >
      <Body>For example a second bus for a crowded shift. Riders are added by the boarding chart.</Body>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <PickerField label="Route" value={routeId} placeholder="Choose route" options={board.routes.map((r) => ({ value: r.id, label: r.name }))} onChange={setRouteId} />
      <PickerField
        label="Shift"
        value={shiftId}
        placeholder="Choose shift"
        options={board.shifts.map((s) => ({ value: s.id, label: `${s.start ? `${s.start} · ` : ""}${s.name}` }))}
        onChange={setShiftId}
      />
      <PickerField label="Bus" value={busId} placeholder="Choose later" options={[{ value: "", label: "Choose later" }, ...board.buses.map((b) => ({ value: String(b.id), label: busLabel(b.number) }))]} onChange={setBusId} />
      <PickerField label="Driver" value={driverId} placeholder="Choose later" options={[{ value: "", label: "Choose later" }, ...board.drivers.map((s) => ({ value: s.id, label: s.name }))]} onChange={setDriverId} />
      <PickerField
        label="Conductor"
        value={conductorId}
        placeholder="Choose later"
        options={[{ value: "", label: "Choose later" }, ...board.conductors.map((s) => ({ value: s.id, label: s.name }))]}
        onChange={setConductorId}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  dateRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  warn: { flexDirection: "row", alignItems: "center", gap: 6, padding: 8, borderRadius: RADII.control },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
