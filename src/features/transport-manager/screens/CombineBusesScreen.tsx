/**
 * /transport-manager/combine-buses (web TransportManagerMergesView): check attendance, approve or reject
 * suggested merges (same route / joined routes), progressive dispatch rule and queue, merge stops, history.
 */
import { useState, type ReactNode } from "react";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";
import { ArrowRight, BusFront, Check, Clock, Fuel, GitMerge, MapPin, Plus, Waypoints, Zap } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Screen, SectionTitle, Skeleton, Stat, WithInfo } from "@/components/ui";
import { RADII } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import {
  useAddMergePoint,
  useClientRoutes,
  useDispatchQueue,
  useMergeAction,
  useMergePoints,
  useMerges,
  useSaveDispatchRule,
  type MergeActionBody,
} from "../api";
import { BadgeRow, Body, ChipTabs, Muted, PickerField, Sheet, StatCell, StatGrid } from "../components/kit";
import { dateTimeIst } from "../format";
import type { DispatchQueue, MergePoint, MergeSuggestion } from "../schemas";

type Tab = "disassembly" | "stitching" | "dispatch" | "mergePoints" | "history";

export function CombineBusesScreen() {
  const { colors } = useTheme();
  const merges = useMerges();
  const points = useMergePoints();
  const queue = useDispatchQueue();
  const action = useMergeAction();
  const [tab, setTab] = useState<Tab>("disassembly");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [adding, setAdding] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const suggestions = merges.data?.suggestions ?? [];
  const pending = suggestions.filter((s) => s.status === "PENDING");
  const history = suggestions.filter((s) => s.status !== "PENDING");
  const same = pending.filter((s) => s.orchestrationType !== "ROUTE_STITCH_CONSOLIDATION");
  const stitch = pending.filter((s) => s.orchestrationType === "ROUTE_STITCH_CONSOLIDATION");
  const fuel = suggestions.filter((s) => s.status === "APPROVED").reduce((a, s) => a + (s.fuelSavedLiters || 0), 0);
  const recon = merges.data?.latestReconciliation ?? null;

  const run = (body: MergeActionBody, key: string, ok: (d: any) => string, after?: () => void) => {
    setBusyKey(key);
    setMsg(null);
    action.mutate(body, {
      onSuccess: (d) => {
        setMsg({ ok: true, text: ok(d) });
        after?.();
      },
      onError: (e) => setMsg({ ok: false, text: e.message }),
      onSettled: () => setBusyKey(null),
    });
  };

  const reconcile = () =>
    run({ action: "RECONCILE_AND_DETECT" }, "reconcile", (d) =>
      `Attendance checked: ${d.plan?.summary?.totalAbsentPruned || 0} absent students removed from the evening list. Found ${d.detectedCount ?? 0} buses that can be merged.`
    );
  const mergeAll = () =>
    NativeAlert.alert(
      `Merge all ${pending.length} suggested buses?`,
      "Riders move to the merged buses and the freed buses are taken off these runs. Their crews and riders are told.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Merge all", style: "destructive", onPress: () => run({ action: "EXECUTE_ALL_RECOMMENDED" }, "all", (d) => d.message || "Buses merged.") },
      ]
    );
  const approve = (s: MergeSuggestion, label: string) =>
    NativeAlert.alert(`${label}?`, `${s.sourceBusName} stands down and its riders move to ${s.targetBusName}.`, [
      { text: "Cancel", style: "cancel" },
      { text: label, onPress: () => run({ action: "APPROVE", suggestionId: s.id }, s.id, (d) => d.message || "Merge approved.") },
    ]);
  const reject = () => {
    if (!rejecting) return;
    run({ action: "REJECT", suggestionId: rejecting, rejectionReason: reason.trim() }, `reject-${rejecting}`, () => "Suggestion marked as rejected.", () => {
      setRejecting(null);
      setReason("");
    });
  };

  return (
    <Screen onRefresh={() => Promise.all([merges.refetch(), points.refetch(), queue.refetch()])}>
      <WithInfo label="Combine buses" info={{ text: "Half-empty buses can meet at a merge stop, or two quiet routes can be joined into one run." }}>
        <Body>Merge half-empty buses when students are absent, to save diesel.</Body>
      </WithInfo>
      <Button label="Check attendance" icon={<GitMerge size={18} color={colors.primaryForeground} />} loading={busyKey === "reconcile"} onPress={reconcile} />
      {pending.length > 0 ? (
        <Button variant="success" label={`Merge all (${pending.length})`} icon={<Zap size={18} color="#ffffff" />} loading={busyKey === "all"} onPress={mergeAll} />
      ) : null}
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      {merges.isError ? <Alert tone="danger" title="Could not load merges">{merges.error.message}</Alert> : null}
      <StatGrid>
        <StatCell><Stat label="Incoming check-ins" value={recon ? recon.total_incoming_attendees : "Not checked"} /></StatCell>
        <StatCell><Stat label="Absent removed" value={recon ? recon.total_absentees_pruned : "Not checked"} /></StatCell>
        <StatCell><Stat label={`Possible merges · ${same.length} same, ${stitch.length} joined`} value={pending.length} /></StatCell>
        <StatCell><Stat label={`Fuel saved · ≈ ₹${Math.round(fuel * 90).toLocaleString("en-IN")}`} value={`${fuel.toFixed(1)} L`} tone="success" /></StatCell>
      </StatGrid>
      <ChipTabs<Tab>
        label="Combine buses sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: "disassembly", label: `Same route (${same.length})` },
          { value: "stitching", label: `Join routes (${stitch.length})` },
          { value: "dispatch", label: `Dispatch (${queue.data?.queue.length ?? 0})` },
          { value: "mergePoints", label: `Merge stops (${points.data?.length ?? 0})` },
          { value: "history", label: `History (${history.length})` },
        ]}
      />
      {merges.isLoading && (tab === "disassembly" || tab === "stitching" || tab === "history") ? <Skeleton lines={2} height={140} /> : null}
      {tab === "disassembly" && merges.data ? (
        <SuggestionList
          title="Merge two buses on the same route"
          intro="When few riders turned up, one bus stops at the merge stop and its students move to the other bus."
          empty={{ icon: <BusFront size={22} color={colors.mutedForeground} />, title: "No buses to merge right now", text: "Every bus has enough riders. Tap Check attendance after the morning check-ins to look again." }}
          list={same}
          approveLabel="Merge and stand down bus"
          busyKey={busyKey}
          onApprove={approve}
          onReject={(id) => setRejecting(id)}
        />
      ) : null}
      {tab === "stitching" && merges.data ? (
        <SuggestionList
          title="Join two half-empty routes"
          intro="One bus serves the stops in use on both routes and skips the empty ones, saving a full bus run."
          empty={{ icon: <Waypoints size={22} color={colors.mutedForeground} />, title: "No routes to join", text: "No neighbouring routes are under half full today. Suggestions appear here when attendance is low on several routes." }}
          list={stitch}
          approveLabel="Join routes"
          stitched
          busyKey={busyKey}
          onApprove={approve}
          onReject={(id) => setRejecting(id)}
        />
      ) : null}
      {tab === "dispatch" ? (queue.data ? <DispatchTab data={queue.data} /> : queue.isError ? <Alert tone="danger">{queue.error.message}</Alert> : <Skeleton lines={2} />) : null}
      {tab === "mergePoints" ? (
        points.data ? <MergePointsTab points={points.data} onAdd={() => setAdding(true)} /> : points.isError ? <Alert tone="danger">{points.error.message}</Alert> : <Skeleton lines={2} />
      ) : null}
      {tab === "history" && merges.data ? <HistoryTab history={history} /> : null}

      <Sheet
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title="Reject this merge?"
        footer={<Button variant="danger" size="lg" label="Reject merge" loading={Boolean(rejecting && busyKey === `reject-${rejecting}`)} onPress={reject} />}
      >
        <Field label="Reason" hint="For example: driver asked for this shift, campus event, maintenance.">
          <Input value={reason} onChangeText={setReason} multiline maxLength={300} style={{ minHeight: 96, textAlignVertical: "top" }} />
        </Field>
      </Sheet>
      <AddMergePointSheet open={adding} onClose={() => setAdding(false)} onDone={(t) => setMsg({ ok: true, text: t })} />
    </Screen>
  );
}

function SuggestionList({
  title,
  intro,
  empty,
  list,
  approveLabel,
  stitched = false,
  busyKey,
  onApprove,
  onReject,
}: {
  title: string;
  intro: string;
  empty: { icon: ReactNode; title: string; text: string };
  list: MergeSuggestion[];
  approveLabel: string;
  stitched?: boolean;
  busyKey: string | null;
  onApprove: (s: MergeSuggestion, label: string) => void;
  onReject: (id: string) => void;
}) {
  const { colors } = useTheme();
  return (
    <>
      <SectionTitle>{title}</SectionTitle>
      <Muted>{intro}</Muted>
      {list.length === 0 ? (
        <Card>
          <EmptyState icon={empty.icon} title={empty.title} description={empty.text} />
        </Card>
      ) : (
        list.map((s) => (
          <Card key={s.id}>
            <Body strong>{stitched ? s.stitchedRouteName || [s.routeName, s.secondaryRouteName].filter(Boolean).join(" + ") : s.routeName}</Body>
            <View style={styles.inline}>
              {stitched ? <Waypoints size={14} color={colors.mutedForeground} /> : <MapPin size={14} color={colors.mutedForeground} />}
              <Muted>
                {stitched
                  ? s.estimatedDetourMinutes
                    ? `Adds about ${s.estimatedDetourMinutes} min`
                    : "Extra time not estimated"
                  : `Merge stop: ${s.mergePointName || "Not set"}`}
              </Muted>
            </View>
            <BadgeRow>
              <Badge tone="green" icon={<Fuel size={12} color={colors.success} />}>{s.fuelSavedLiters ? `Saves about ${s.fuelSavedLiters} L` : "Fuel saving not estimated"}</Badge>
            </BadgeRow>
            {stitched ? (
              <>
                <Muted>{`Main route: ${s.routeName}`}</Muted>
                <Muted>{`Joined route: ${s.secondaryRouteName || "Not set"}`}</Muted>
              </>
            ) : null}
            <View style={styles.pair}>
              <View style={[styles.side, { backgroundColor: colors.subtle }]}>
                <Muted>Stands down</Muted>
                <Body strong>{s.sourceBusName}</Body>
                <Muted>{`${s.sourceOccupancy} riders`}</Muted>
              </View>
              <ArrowRight size={18} color={colors.mutedForeground} />
              <View style={[styles.side, { backgroundColor: colors.subtle }]}>
                <Muted>Carries everyone</Muted>
                <Body strong>{s.targetBusName}</Body>
                <Muted>{`${s.combinedOccupancy}/${s.targetCapacity} seats · ${s.remainingSeats} free`}</Muted>
              </View>
            </View>
            <View style={styles.inline}>
              <Button style={{ flex: 1 }} variant="secondary" label="Reject" onPress={() => onReject(s.id)} />
              <Button style={{ flex: 2 }} label={approveLabel} icon={<Check size={16} color={colors.primaryForeground} />} loading={busyKey === s.id} onPress={() => onApprove(s, approveLabel)} />
            </View>
          </Card>
        ))
      )}
    </>
  );
}

const DISPATCH_STATUS: Record<string, { label: string; tone: "green" | "blue" | "neutral" }> = {
  READY_TO_DISPATCH: { label: "Ready to leave", tone: "green" },
  DISPATCHED: { label: "Left", tone: "blue" },
  BOARDING: { label: "Boarding", tone: "neutral" },
};

function DispatchTab({ data }: { data: DispatchQueue }) {
  const { colors } = useTheme();
  const save = useSaveDispatchRule();
  const [pct, setPct] = useState(String(data.config?.min_occupancy_percent ?? 80));
  const [wait, setWait] = useState(String(data.config?.max_wait_minutes ?? 15));
  const enabled = data.config?.progressive_dispatch_enabled ?? true;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const minPct = Number(pct) || 0;
  const submit = () => {
    const p = Number(pct);
    const w = Number(wait);
    if (!Number.isFinite(p) || p < 50 || p > 100) return setMsg({ ok: false, text: "Leave when full must be 50 to 100%." });
    if (!Number.isFinite(w) || w < 5 || w > 60) return setMsg({ ok: false, text: "Longest wait must be 5 to 60 minutes." });
    save.mutate(
      { minOccupancyPercent: p, maxWaitMinutes: w, enabled },
      { onSuccess: () => setMsg({ ok: true, text: "Dispatch rule saved." }), onError: (e) => setMsg({ ok: false, text: e.message }) }
    );
  };
  return (
    <Card>
      <SectionTitle>Progressive dispatch</SectionTitle>
      <Muted>Buses leave one by one as they reach the target occupancy, so the campus bay does not jam.</Muted>
      <View style={styles.inline}>
        <View style={{ flex: 1 }}>
          <Field label="Leave when full (%)">
            <Input value={pct} onChangeText={setPct} keyboardType="number-pad" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Longest wait (min)">
            <Input value={wait} onChangeText={setWait} keyboardType="number-pad" />
          </Field>
        </View>
      </View>
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      <Button label="Save rule" loading={save.isPending} onPress={submit} />
      {data.queue.length === 0 ? (
        <EmptyState icon={<BusFront size={22} color={colors.mutedForeground} />} title="No buses waiting to leave" description="Buses appear here while they board at campus." />
      ) : (
        data.queue.map((b) => {
          const st = DISPATCH_STATUS[b.dispatchStatus] ?? { label: b.dispatchStatus, tone: "neutral" as const };
          const full = b.occupancyPercent >= minPct;
          return (
            <View key={b.id} style={[styles.queue, { borderColor: b.isReadyToDispatch ? colors.successBorder : colors.border, backgroundColor: b.isReadyToDispatch ? colors.successSoft : colors.card }]}>
              <View style={styles.inline}>
                <View style={{ flex: 1 }}>
                  <Body strong>{b.busNumber}</Body>
                  <Muted>{b.routeName}</Muted>
                </View>
                <Badge tone={st.tone} dot={b.dispatchStatus === "READY_TO_DISPATCH"}>{st.label}</Badge>
              </View>
              <View style={styles.inline}>
                <Muted>{`${b.occupancy}/${b.capacity} seats`}</Muted>
                <View style={{ flex: 1 }} />
                <Body strong>{`${b.occupancyPercent}%${full ? " · full enough" : ""}`}</Body>
              </View>
              <View
                accessibilityRole="progressbar"
                accessibilityLabel={`Bus ${b.busNumber} occupancy`}
                accessibilityValue={{ min: 0, max: 100, now: Math.min(100, b.occupancyPercent) }}
                style={[styles.bar, { backgroundColor: colors.subtle }]}
              >
                <View style={{ width: `${Math.min(100, b.occupancyPercent)}%`, height: "100%", borderRadius: 4, backgroundColor: full ? colors.success : colors.primary }} />
              </View>
            </View>
          );
        })
      )}
    </Card>
  );
}

function MergePointsTab({ points, onAdd }: { points: MergePoint[]; onAdd: () => void }) {
  const { colors } = useTheme();
  return (
    <Card>
      <SectionTitle>Merge stops</SectionTitle>
      <Muted>Route stops where riders may change bus and a bus may stand down.</Muted>
      <Button label="Add merge stop" icon={<Plus size={16} color={colors.primaryForeground} />} onPress={onAdd} />
      {points.length === 0 ? (
        <EmptyState icon={<MapPin size={22} color={colors.mutedForeground} />} title="No merge stops yet" description="Add a stop where buses on a route can meet." />
      ) : (
        points.map((p) => (
          <View key={p.id} style={[styles.queue, { borderColor: colors.border }]}>
            <BadgeRow>
              <Badge>{p.code}</Badge>
              <Badge tone={p.isActive === false ? "neutral" : "green"}>{p.isActive === false ? "Inactive" : "Active"}</Badge>
            </BadgeRow>
            <Body strong>{p.name}</Body>
            <Muted>{`Route: ${p.routeName || p.routeId}`}</Muted>
            {p.stopName ? <Muted>{`Stop: ${p.stopName}`}</Muted> : null}
          </View>
        ))
      )}
    </Card>
  );
}

function HistoryTab({ history }: { history: MergeSuggestion[] }) {
  const { colors } = useTheme();
  return (
    <Card>
      <SectionTitle>Merge history and fuel saved</SectionTitle>
      {history.length === 0 ? (
        <EmptyState icon={<Clock size={22} color={colors.mutedForeground} />} title="No merges reviewed yet" description="Approved and rejected suggestions are listed here." />
      ) : (
        history.map((s) => (
          <View key={s.id} style={[styles.queue, { borderColor: colors.border }]}>
            <BadgeRow>
              <Badge tone={s.status === "APPROVED" ? "green" : "red"}>{s.status === "APPROVED" ? "Approved" : "Rejected"}</Badge>
              <Body strong>{`${s.sourceBusName} → ${s.targetBusName}`}</Body>
            </BadgeRow>
            <Muted>{s.routeName}</Muted>
            <Muted>{`${s.status === "APPROVED" ? "Approved" : "Rejected"} by ${s.reviewedBy || "Not recorded"} on ${dateTimeIst(s.reviewedAt || s.createdAt)}`}</Muted>
            {s.status === "APPROVED" ? <Muted>{s.fuelSavedLiters ? `About ${s.fuelSavedLiters} L diesel saved` : "Fuel saving not estimated"}</Muted> : null}
            {s.status === "REJECTED" ? <Muted>{`Reason: ${s.rejectionReason || "Not given"}`}</Muted> : null}
          </View>
        ))
      )}
    </Card>
  );
}

function AddMergePointSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (text: string) => void }) {
  const routes = useClientRoutes(open);
  const add = useAddMergePoint();
  const [routeId, setRouteId] = useState("");
  const [stopId, setStopId] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const stops = routes.data?.find((r) => r.id === routeId)?.stops ?? [];
  const submit = () => {
    setError(null);
    if (!routeId || !stopId || !name.trim() || !code.trim()) return setError("Choose a route and a stop, and enter a name and a code.");
    add.mutate(
      { routeId, stopId, name: name.trim(), code: code.trim(), description: notes.trim() || undefined },
      {
        onSuccess: () => {
          onDone(`Merge stop ${code.trim().toUpperCase()} added.`);
          setRouteId("");
          setStopId("");
          setName("");
          setCode("");
          setNotes("");
          onClose();
        },
        onError: (e) => setError(e.message),
      }
    );
  };
  return (
    <Sheet open={open} onClose={onClose} title="Add a merge stop" footer={<Button size="lg" label="Add merge stop" loading={add.isPending} onPress={submit} />}>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {routes.isError ? <Alert tone="danger">{routes.error.message}</Alert> : null}
      {routes.isLoading ? <Skeleton lines={1} height={46} /> : null}
      <PickerField
        label="Route (required)"
        value={routeId}
        placeholder="Choose a route"
        options={(routes.data ?? []).map((r) => ({ value: r.id, label: r.name }))}
        onChange={(v) => {
          setRouteId(v);
          setStopId("");
        }}
      />
      <PickerField
        label="Stop on this route (required)"
        value={stopId}
        disabled={!routeId}
        placeholder={routeId ? "Choose a stop" : "Choose a route first"}
        hint="Where the two buses meet."
        options={stops.map((s) => ({ value: s.stopId, label: s.stop?.name || "Stop" }))}
        onChange={(v) => {
          setStopId(v);
          if (!name) setName(stops.find((s) => s.stopId === v)?.stop?.name || "");
        }}
      />
      <Field label="Name (required)">
        <Input value={name} onChangeText={setName} maxLength={80} />
      </Field>
      <Field label="Code (required)" hint="Short and unique, for example MP-1.">
        <Input value={code} onChangeText={(t) => setCode(t.toUpperCase())} maxLength={20} autoCapitalize="characters" autoCorrect={false} />
      </Field>
      <Field label="Notes (optional)">
        <Input value={notes} onChangeText={setNotes} maxLength={200} multiline style={{ minHeight: 72, textAlignVertical: "top" }} />
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  pair: { flexDirection: "row", alignItems: "center", gap: 8 },
  side: { flex: 1, borderRadius: RADII.control, padding: 10, gap: 2 },
  queue: { borderWidth: 1, borderRadius: RADII.control, padding: 12, gap: 6 },
  bar: { height: 8, borderRadius: 4, overflow: "hidden" },
});
