/**
 * Bus routes board (web /transport-admin/bus-routes, BusRoutesView) for the phone: tap a bus to pick it, then
 * "Place here" on a route, or tap a bus on a route to replace it (the picked bus needs the same or more seats).
 * Moves are a draft (Undo, Discard) until Publish: one transaction (rpc set_bus_routes), riders of the changed
 * routes are told. POST /api/transport-manager/fleet-plan { action: "ROUTES" }.
 */
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { BusFront, Check, Undo2 } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen, Stat } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useFleetPlan, useFleetPlanAction } from "../api";
import { errorText, SearchField, SectionHead, ToggleRow, useFlash } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import { affectedRoutes, assignmentsOf, averageCapacity, busesNeeded, diffAssignments, isInService, moveBus, replacementsOf, routeHealth, type Assignments } from "../lib/fleet-board";
import type { FleetPlan, PlanBus } from "../types";

export function BusRoutesScreen() {
  const q = useFleetPlan();
  return (
    <Screen onRefresh={() => q.refetch()}>
      <QueryState query={q}>{(plan) => <Board plan={plan} />}</QueryState>
    </Screen>
  );
}

function Board({ plan }: { plan: FleetPlan }) {
  const { colors } = useTheme();
  const [flash, show] = useFlash();
  const save = useFleetPlanAction();
  const saved = useMemo(() => assignmentsOf(plan.buses), [plan.buses]);
  const [draft, setDraft] = useState<Assignments>(saved);
  const [history, setHistory] = useState<Assignments[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [review, setReview] = useState(false);
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setDraft(saved);
    setHistory([]);
    setPicked(null);
  }, [saved]);
  const busById = useMemo(() => new Map(plan.buses.map((b) => [b.id, b])), [plan.buses]);
  const routeIds = useMemo(() => new Set(plan.routes.map((r) => r.id)), [plan.routes]);
  const avgCap = useMemo(() => averageCapacity(plan.buses), [plan.buses]);
  const changes = useMemo(() => diffAssignments(saved, draft), [saved, draft]);
  const changed = useMemo(() => new Set(affectedRoutes(changes)), [changes]);
  const replacements = useMemo(() => replacementsOf(changes), [changes]);
  const ridersTold = plan.routes.filter((r) => changed.has(r.id)).reduce((n, r) => n + r.riders, 0);
  const busesOn = (routeId: string) => plan.buses.filter((b) => draft[b.id] === routeId).sort((a, b) => a.number - b.number);
  const pool = plan.buses.filter((b) => !draft[b.id] || !routeIds.has(draft[b.id] as string)).sort((a, b) => a.number - b.number);
  const poolReady = pool.filter(isInService);
  const poolOut = pool.filter((b) => !isInService(b));
  const routeName = (id: string | null) => (id ? plan.routes.find((r) => r.id === id)?.name ?? "Route not active" : "Not on a route");
  const shownRoutes = plan.routes.filter((r) => !query.trim() || r.name.toLowerCase().includes(query.trim().toLowerCase()));
  const short = plan.routes.filter((r) => {
    const need = busesNeeded(r.riders, avgCap);
    return need != null && busesOn(r.id).length < need;
  }).length;
  const pickedBus = picked != null ? busById.get(picked) ?? null : null;

  const apply = (busId: number, to: string | null, swapWith?: number | null) => {
    const bus = busById.get(busId);
    if (!bus) return;
    if (to && !isInService(bus)) return show(`Bus ${bus.number} is ${bus.status === "MAINTENANCE" ? "in maintenance" : "inactive"}, so it cannot run a route.`, "danger");
    const swapBus = swapWith != null ? busById.get(swapWith) : null;
    if (swapBus && (draft[busId] ?? null) && !isInService(swapBus)) return show(`Bus ${swapBus.number} is not in service, so it cannot take Bus ${bus.number}'s route.`, "danger");
    if (swapBus && to && bus.capacity != null && swapBus.capacity != null && bus.capacity < swapBus.capacity)
      return show(`Bus ${bus.number} has ${bus.capacity} seats and Bus ${swapBus.number} has ${swapBus.capacity}. Use a bus with the same or more seats.`, "danger");
    const next = moveBus(draft, busId, to, swapWith);
    if (next === draft || diffAssignments(draft, next).length === 0) return;
    setHistory((h) => [...h.slice(-49), draft]);
    setDraft(next);
    setPicked(null);
  };
  const tapBus = (busId: number) => {
    if (picked != null && picked !== busId && (draft[picked] ?? null) === (draft[busId] ?? null)) return setPicked(busId);
    if (picked != null && picked !== busId) return apply(picked, draft[busId] ?? null, busId);
    setPicked((p) => (p === busId ? null : busId));
  };
  const chip = (b: PlanBus, onRoute: string | null) => {
    const on = picked === b.id;
    const moved = (saved[b.id] ?? null) !== (draft[b.id] ?? null);
    const replaceHint = picked != null && picked !== b.id && (draft[picked] ?? null) !== (draft[b.id] ?? null);
    return (
      <Pressable
        key={b.id}
        onPress={() => tapBus(b.id)}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={`Bus ${b.number}, ${b.capacity ?? "?"} seats${moved ? ", moved" : ""}${on ? ", picked" : ""}${replaceHint ? `. Tap to put Bus ${pickedBus?.number} in its place` : ""}`}
        style={{
          minHeight: 48,
          minWidth: 96,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: RADII.control,
          borderWidth: on ? 2 : 1,
          borderColor: on ? colors.primary : moved ? colors.warning : colors.border,
          backgroundColor: on ? colors.brandSoft : colors.card,
          justifyContent: "center",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {on ? <Check size={14} color={colors.primary} /> : <BusFront size={14} color={colors.mutedForeground} />}
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Bus {b.number}</Text>
        </View>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
          {b.capacity ?? "?"} seats{moved ? " · moved" : ""}
          {replaceHint ? " · tap to replace" : ""}
        </Text>
      </Pressable>
    );
  };
  const publish = () =>
    save.mutate(
      { action: "ROUTES", changes: changes.map((c) => ({ busId: c.busId, from: c.from, to: c.to })), notifyRiders: notify },
      {
        onSuccess: (r: any) => {
          setReview(false);
          show(
            `Saved ${r?.changed ?? changes.length} change${(r?.changed ?? changes.length) === 1 ? "" : "s"}. ` +
              (r?.runsMoved ? `${r.runsMoved} upcoming run${r.runsMoved === 1 ? "" : "s"} moved to the new bus. ` : "") +
              (notify ? `${r?.ridersTold ?? 0} people told.` : "Nobody was told.")
          );
        },
        onError: (e) => setError(errorText(e, "Could not save the changes.")),
      }
    );
  return (
    <>
      {flash}
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Tap a bus, then “Place here” on a route. Tap a bus on a route to replace it. Publish to save and tell riders.</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Stat label="On a route" value={plan.buses.filter((b) => draft[b.id] && routeIds.has(draft[b.id] as string)).length} />
        <Stat label="Not on a route" value={poolReady.length} tone={poolReady.length ? "warning" : "default"} />
        <Stat label="Routes short" value={short} tone={short ? "danger" : "success"} />
      </View>
      {!plan.ready ? <Alert tone="warning" title="Database update needed">Saving needs the fleet plan database updates.</Alert> : null}
      {pickedBus ? (
        <Card>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
            Bus {pickedBus.number} picked ({routeName(draft[pickedBus.id] ?? null)})
          </Text>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Tap “Place here” on a route, or a bus on a route to put Bus {pickedBus.number} in its place.</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {draft[pickedBus.id] ? <Button style={{ flex: 1 }} variant="secondary" label="Take off the route" onPress={() => apply(pickedBus.id, null)} /> : null}
            <Button style={{ flex: 1 }} variant="ghost" label="Cancel" onPress={() => setPicked(null)} />
          </View>
        </Card>
      ) : null}
      {changes.length > 0 ? (
        <Card>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
            {changes.length} unpublished change{changes.length === 1 ? "" : "s"}
          </Text>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Button style={{ flexGrow: 1 }} label="Publish" onPress={() => (setError(null), setReview(true))} />
            <Button variant="secondary" label="Undo" icon={<Undo2 size={16} color={colors.foreground} />} disabled={!history.length} onPress={() => (setDraft(history[history.length - 1]), setHistory((h) => h.slice(0, -1)), setPicked(null))} />
            <Button variant="secondary" label="Discard" onPress={() => (setDraft(saved), setHistory([]), setPicked(null))} />
          </View>
        </Card>
      ) : null}

      <SectionHead title={`Not on a route (${poolReady.length})`} />
      {poolReady.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Every bus in service is on a route.</Text> : <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{poolReady.map((b) => chip(b, null))}</View>}
      {poolOut.length > 0 ? (
        <>
          <Text style={[TYPE.labelStrong, { color: colors.mutedForeground }]}>Not in service ({poolOut.length})</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {poolOut.map((b) => (
              <Pressable
                key={b.id}
                onPress={() => show(`Bus ${b.number} is not in service. Change its status in Bus fleet first.`, "info")}
                accessibilityRole="button"
                accessibilityLabel={`Bus ${b.number}, not in service`}
                style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: "center", borderRadius: RADII.control, borderWidth: 1, borderStyle: "dashed", borderColor: colors.border }}
              >
                <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Bus {b.number} · {b.status === "MAINTENANCE" ? "workshop" : "inactive"}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <SectionHead title="Routes" />
      <SearchField value={query} onChange={setQuery} placeholder="Route name" label="Search routes" />
      {shownRoutes.length === 0 ? (
        <Card>
          <EmptyState icon={<BusFront size={22} color={colors.mutedForeground} />} title={plan.routes.length ? "No routes match" : "No active routes"} description={plan.routes.length ? "Try another search." : "Create a route in Routes and stops first."} />
        </Card>
      ) : (
        shownRoutes.map((r) => {
          const on = busesOn(r.id);
          const need = busesNeeded(r.riders, avgCap);
          const health = routeHealth(r.riders, need, on.length);
          const seats = on.reduce((n, b) => n + (b.capacity || 0), 0);
          const canPlace = pickedBus && isInService(pickedBus) && draft[pickedBus.id] !== r.id;
          return (
            <Card key={r.id}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{r.name}</Text>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                    {r.riders} riders · {seats} seats{need != null ? ` · needs ${need} bus${need === 1 ? "" : "es"}` : ""}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Badge tone={health.tone}>{health.text}</Badge>
                  {changed.has(r.id) ? <Badge tone="amber">Changed</Badge> : null}
                </View>
              </View>
              {on.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{on.map((b) => chip(b, r.id))}</View> : <Text style={[TYPE.body, { color: colors.danger }]}>No bus on this route.</Text>}
              {canPlace ? <Button label={`Place Bus ${pickedBus!.number} here`} onPress={() => apply(pickedBus!.id, r.id)} /> : null}
            </Card>
          );
        })
      )}

      <FormSheet open={review} title="Publish changes" onClose={() => setReview(false)} primaryLabel="Publish" onPrimary={publish} primaryLoading={save.isPending} primaryDisabled={!plan.ready || changes.length === 0}>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Permanent, from the next run. A bus that replaces another also takes its runs that have not left yet.</Text>
        {changes.map((c) => {
          const rep = replacements.find((x) => x.in === c.busId);
          return (
            <Card key={c.busId}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
                Bus {busById.get(c.busId)?.number ?? c.busId}
                {rep ? ` replaces Bus ${busById.get(rep.out)?.number ?? rep.out}` : ""}
              </Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                {routeName(c.from)} → {routeName(c.to)}
              </Text>
            </Card>
          );
        })}
        <ToggleRow label="Tell riders" description={`About ${ridersTold} riders of the changed routes get a message with their new bus.`} value={notify} onChange={setNotify} />
      </FormSheet>
    </>
  );
}
