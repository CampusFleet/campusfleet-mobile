/**
 * Route Studio for the phone (web /transport-admin/routes, /routes/corridors/[id], /routes/corridors/create):
 * list of corridors → corridor detail (map, stops in order, buses on it with assign / unassign, today's trips,
 * edit, delete) → step-by-step editor (1 details + depot, 2 stops: add existing, drop a new pin, edit, reorder
 * with up / down, 3 review with the road distance) that saves like the web studio (PUT /api/transport-admin/routes).
 * Inter-campus routes are managed by the super admin and are read-only here.
 */
import { useEffect, useMemo, useState } from "react";
import { router, Stack } from "expo-router";
import { Alert as RNAlert, Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown, BusFront, MapPin, Pencil, Plus, Route as RouteIcon, Trash2, Warehouse, X } from "lucide-react-native";
import { api } from "@/api/client";
import { TransitMap } from "@/components/TransitMap";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, ListRow, QueryState, Screen, Skeleton, Stat } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { fetchRoadPath } from "@/lib/directions";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction, useClientState, useRestZones } from "../api";
import { Chips, errorText, KeyValue, OptionPicker, SearchField, SectionHead, Steps, ToggleRow, useFlash, usePaged } from "../components/controls";
import { DepotForm } from "../components/DepotForm";
import { FormSheet } from "../components/FormSheet";
import { PinField } from "../components/PinField";
import type { LatLng } from "../components/pin-picker-shared";
import { buildCorridorSave, draftStopsOf, isCampusTerminalStop, isDraftId, moveStop, newStopCode, straightKm, type DraftStop } from "../lib/corridor";
import { distanceMeters, istDay, runStatusLabel, runStatusTone } from "../lib/format";
import type { Campus, ClientState, RestZone, Route } from "../types";

function useCampus(cs: ClientState | undefined) {
  const { user } = useAuth();
  const campuses = cs?.campuses || [];
  const [campusId, setCampusId] = useState("");
  useEffect(() => {
    if (!campusId && campuses.length) setCampusId(campuses.find((c) => c.id === user?.campusId)?.id || campuses[0].id);
  }, [campuses, campusId, user?.campusId]);
  return { campuses, campus: campuses.find((c) => c.id === campusId) || null, campusId, setCampusId };
}

const inCampus = (r: Route, campusId: string) =>
  r.routeKind === "INTER_CAMPUS" ? r.originCampusId === campusId || r.destinationCampusId === campusId || (!r.originCampusId && !r.destinationCampusId && r.campusId === campusId) : !r.campusId || r.campusId === campusId;

const mapStops = (route: Route) =>
  route.stops
    .slice()
    .sort((a, b) => a.stopOrder - b.stopOrder)
    .filter((rs) => rs.stop)
    .map((rs, i) => ({ id: `${rs.stopId}-${i}`, name: rs.stop.name, latitude: Number(rs.stop.latitude), longitude: Number(rs.stop.longitude), badgeText: String(i + 1) }));

// ── List ───────────────────────────────────────────────────────────────────

export function RoutesScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const cs = useClientState();
  const { campuses, campus, campusId, setCampusId } = useCampus(cs.data);
  const [q, setQ] = useState("");
  const routes = useMemo(
    () =>
      (cs.data?.routes || [])
        .filter((r) => !campusId || inCampus(r, campusId))
        .filter((r) => !q.trim() || `${r.name} ${r.code}`.toLowerCase().includes(q.trim().toLowerCase()))
        .sort((a, b) => Number(a.routeKind === "INTER_CAMPUS") - Number(b.routeKind === "INTER_CAMPUS") || a.name.localeCompare(b.name)),
    [cs.data, campusId, q]
  );
  const paged = usePaged(routes, 30);
  const busesOn = (id: string) => (cs.data?.buses || []).filter((b) => b.currentRouteId === id).length;
  return (
    <Screen onRefresh={() => cs.refetch()}>
      <QueryState query={cs}>
        {() =>
          campuses.length === 0 ? (
            <Card>
              <EmptyState icon={<RouteIcon size={22} color={colors.mutedForeground} />} title="No campus assigned" description="You have no campus yet. Ask your administrator to assign your campus on Accounts and roles." />
            </Card>
          ) : (
            <>
              <Button label="Create route" icon={<Plus size={18} color={colors.primaryForeground} />} onPress={() => router.push(to("routes/corridors/create", campusId ? { campusId } : undefined))} />
              {campuses.length > 1 ? <Chips label="Campus" value={campusId} onChange={setCampusId} options={campuses.map((c) => ({ value: c.id, label: c.name }))} /> : null}
              <ListRow label="Campus locations" hint="Gate, parking and depot areas" icon={<MapPin size={18} color={colors.primary} />} onPress={() => router.push(to("routes/locations"))} />
              <SearchField value={q} onChange={setQ} placeholder="Route name or code" label="Search routes" />
              {routes.length === 0 ? (
                <Card>
                  <EmptyState icon={<RouteIcon size={22} color={colors.mutedForeground} />} title={q ? "No routes match" : "No routes yet"} description={q ? "Try another search." : `Create the first route of ${campus?.name || "your campus"}.`} />
                </Card>
              ) : (
                paged.items.map((r) => {
                  const n = r.stops.filter((rs) => !(campus && rs.stop && isCampusTerminalStop(rs.stop, campus))).length;
                  return (
                    <ListRow
                      key={r.id}
                      label={r.name}
                      hint={[r.code, `${n} stop${n === 1 ? "" : "s"}`, r.totalDistanceKm ? `${r.totalDistanceKm} km` : null, `${busesOn(r.id)} bus${busesOn(r.id) === 1 ? "" : "es"}`].filter(Boolean).join(" · ")}
                      icon={<RouteIcon size={18} color={colors.primary} />}
                      right={r.routeKind === "INTER_CAMPUS" ? <Badge tone="blue">Inter-campus</Badge> : r.isActive === false ? <Badge>Off</Badge> : null}
                      onPress={() => router.push(to(`routes/corridors/${encodeURIComponent(r.id)}`))}
                    />
                  );
                })
              )}
              {paged.more}
            </>
          )
        }
      </QueryState>
    </Screen>
  );
}

// ── Detail ─────────────────────────────────────────────────────────────────

export function CorridorDetailScreen({ routeId }: { routeId: string }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const cs = useClientState();
  const [flash, show] = useFlash();
  const [assignOpen, setAssignOpen] = useState(false);
  const [busId, setBusId] = useState("");
  const writes = { invalidate: [taKeys.fleetPlan, taKeys.demand], clientState: true };
  const setBusRoute = useAction((v: { busId: number; routeId: string | null }) => api.patch("/api/transport-admin/buses", { currentRouteId: v.routeId }, { query: { id: v.busId } }), writes);
  const remove = useAction(() => api.delete("/api/transport-admin/routes", { query: { id: routeId } }), writes);
  return (
    <Screen onRefresh={() => cs.refetch()}>
      {flash}
      <QueryState query={cs}>
        {(d) => {
          const route = d.routes.find((r) => r.id === routeId);
          if (!route) {
            return (
              <Card>
                <EmptyState icon={<RouteIcon size={22} color={colors.mutedForeground} />} title="Corridor not found" description="It may have been deleted." action={<Button variant="secondary" label="All routes" onPress={() => router.back()} />} />
              </Card>
            );
          }
          const inter = route.routeKind === "INTER_CAMPUS";
          const ordered = route.stops.slice().sort((a, b) => a.stopOrder - b.stopOrder).filter((rs) => rs.stop);
          const buses = d.buses.filter((b) => b.currentRouteId === route.id).sort((a, b) => a.busNumber - b.busNumber);
          const today = istDay();
          const trips = d.trips.filter((t) => t.routeId === route.id && t.tripDate === today);
          return (
            <>
              <Stack.Screen options={{ title: route.name }} />
              <Card>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: route.color || colors.primary }} />
                  <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]}>{route.name}</Text>
                  {route.code ? <Badge>{route.code}</Badge> : null}
                </View>
                <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                  {route.totalDistanceKm ? `${route.totalDistanceKm} km` : "Distance not set"}
                  {route.estimatedDurationMins ? ` · about ${route.estimatedDurationMins} min` : ""}
                  {inter ? " · Inter-campus shuttle" : " · Depot ⇄ campus corridor"}
                </Text>
                {inter ? (
                  <Alert tone="info">A super admin manages inter-campus routes. You can see it here.</Alert>
                ) : (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Button style={{ flex: 1 }} variant="secondary" label="Edit" icon={<Pencil size={16} color={colors.foreground} />} onPress={() => router.push(to("routes/corridors/create", { routeId: route.id }))} />
                    <IconButton
                      label={`Delete ${route.name}`}
                      icon={<Trash2 size={18} color={colors.danger} />}
                      onPress={() =>
                        RNAlert.alert(`Delete ${route.name}?`, `Corridor ${route.code || ""} will be deleted permanently. This cannot be undone.`, [
                          { text: "Cancel", style: "cancel" },
                          {
                            text: "Delete corridor",
                            style: "destructive",
                            onPress: () =>
                              remove.mutate(undefined, {
                                onSuccess: () => router.back(),
                                onError: (e) => show(errorText(e, "Could not delete the corridor."), "danger"),
                              }),
                          },
                        ])
                      }
                    />
                  </View>
                )}
              </Card>
              <View style={{ height: 280, borderRadius: RADII.card, overflow: "hidden", borderWidth: 1, borderColor: colors.border }}>
                <TransitMap stops={mapStops(route)} routeColor={route.color} />
              </View>
              <Card>
                <SectionHead title={`Stops (${ordered.length})`} subtitle={inter ? undefined : "In order from the far end to campus. Evening runs go the other way."} />
                {ordered.map((rs, i) => (
                  <View key={`${rs.stopId}-${i}`} style={{ flexDirection: "row", gap: 10, alignItems: "center", minHeight: 40 }}>
                    <Text style={[TYPE.bodyStrong, { color: colors.primary, width: 24 }]}>{i + 1}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[TYPE.body, { color: colors.foreground }]}>{rs.stop.name}</Text>
                      {rs.stop.landmark ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{rs.stop.landmark}</Text> : null}
                    </View>
                    {rs.stop.isBusMergeStop ? <Badge tone="amber">Merge stop</Badge> : null}
                    {rs.stop.zoneCode ? <Badge>{rs.stop.zoneCode}</Badge> : null}
                  </View>
                ))}
              </Card>
              <Card>
                <SectionHead
                  title="Buses on this corridor"
                  action={!inter ? <Button variant="secondary" label="Assign bus" icon={<Plus size={16} color={colors.foreground} />} onPress={() => (setBusId(""), setAssignOpen(true))} /> : undefined}
                />
                {buses.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No buses on this corridor yet.</Text> : null}
                {buses.map((b) => (
                  <View key={b.id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <BusFront size={18} color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Bus {b.busNumber}</Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                        {b.registrationNo || "Registration not set"} · {b.capacity ? `${b.capacity} seats` : "Seats not set"}
                      </Text>
                    </View>
                    {!inter ? (
                      <IconButton
                        label={`Unassign Bus ${b.busNumber}`}
                        icon={<X size={18} color={colors.danger} />}
                        onPress={() =>
                          RNAlert.alert("Unassign this bus?", `Bus ${b.busNumber} will no longer run on ${route.name}.`, [
                            { text: "Cancel", style: "cancel" },
                            {
                              text: "Unassign bus",
                              style: "destructive",
                              onPress: () => setBusRoute.mutate({ busId: b.id, routeId: null }, { onSuccess: () => show(`Bus ${b.busNumber} taken off ${route.name}.`), onError: (e) => show(errorText(e), "danger") }),
                            },
                          ])
                        }
                      />
                    ) : null}
                  </View>
                ))}
              </Card>
              <Card>
                <SectionHead title="Trips today" action={<Badge tone={trips.some((t) => t.status === "IN_PROGRESS") ? "green" : "neutral"}>{`${trips.filter((t) => t.status === "IN_PROGRESS").length} live`}</Badge>} />
                {trips.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No trips today. Schedule one from Trips.</Text> : null}
                {trips.map((t) => {
                  const bus = d.buses.find((b) => b.id === t.busId);
                  const shift = d.shifts.find((s) => s.id === t.shiftId);
                  return (
                    <View key={t.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{bus ? `Bus ${bus.busNumber}` : "Bus not set"}</Text>
                        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{shift?.name || "Shift not set"} · Trip {t.tripCode || t.id.slice(0, 6)}</Text>
                      </View>
                      <Badge tone={runStatusTone(t.status)}>{runStatusLabel(t.status)}</Badge>
                    </View>
                  );
                })}
              </Card>
              <FormSheet
                open={assignOpen}
                title={`Assign a bus to ${route.name}`}
                onClose={() => setAssignOpen(false)}
                primaryLabel="Assign bus"
                primaryDisabled={!busId}
                primaryLoading={setBusRoute.isPending}
                onPrimary={() =>
                  setBusRoute.mutate(
                    { busId: Number(busId), routeId: route.id },
                    {
                      onSuccess: () => {
                        setAssignOpen(false);
                        show(`Bus allocated to ${route.name}.`);
                      },
                      onError: (e) => show(errorText(e, "Could not allocate the bus."), "danger"),
                    }
                  )
                }
              >
                <Text style={[TYPE.body, { color: colors.mutedForeground }]}>The bus moves from its current route from its next run. Riders of the changed routes are told.</Text>
                <OptionPicker
                  label="Bus"
                  value={busId}
                  onChange={setBusId}
                  searchable
                  options={d.buses
                    .filter((b) => b.currentRouteId !== route.id)
                    .sort((a, b) => a.busNumber - b.busNumber)
                    .map((b) => ({ value: String(b.id), label: `Bus ${b.busNumber}`, hint: `${b.capacity} seats · ${b.currentRouteId ? `now on ${d.routes.find((r) => r.id === b.currentRouteId)?.name || "another route"}` : "not on a route"}` }))}
                />
              </FormSheet>
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}

// ── Editor ─────────────────────────────────────────────────────────────────

const STEPS = ["Details", "Stops", "Review"];

export function CorridorEditorScreen({ routeId, campusId: campusParam }: { routeId?: string; campusId?: string }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const cs = useClientState();
  const depots = useRestZones();
  const { campuses, campus, campusId, setCampusId } = useCampus(cs.data);
  const route = routeId ? cs.data?.routes.find((r) => r.id === routeId) || null : null;
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [restZoneId, setRestZoneId] = useState<string>("");
  const [stops, setStops] = useState<DraftStop[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, show] = useFlash();
  const [pickOpen, setPickOpen] = useState(false);
  const [pickQ, setPickQ] = useState("");
  const [editing, setEditing] = useState<{ index: number | null; stop: DraftStop } | null>(null);
  const [depotForm, setDepotForm] = useState<{ open: boolean; depot: RestZone | null }>({ open: false, depot: null });

  useEffect(() => {
    if (campusParam && !route) setCampusId(campusParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campusParam]);
  // Load the route being edited once its campus is known.
  useEffect(() => {
    if (loaded || !cs.data) return;
    if (routeId && !route) return;
    if (route) {
      const c = cs.data.campuses.find((x) => x.id === route.campusId) || campus;
      if (route.campusId) setCampusId(route.campusId);
      setName(route.name);
      setCode(route.code || "");
      setRestZoneId(route.restZoneId || "");
      setStops(draftStopsOf(route, c || null));
    }
    setLoaded(true);
  }, [cs.data, route, routeId, campus, loaded, setCampusId]);

  const campusDepots = (depots.data || []).filter((d) => d.campusId === campusId);
  const zones = (cs.data?.transitZones || []).filter((z) => z.campusId === campusId && z.isActive !== false);
  const catalog = (cs.data?.stops || []).filter((s) => s.campusId === campusId && !(campus && isCampusTerminalStop(s, campus)));
  const used = new Set(stops.map((s) => s.id));
  const last = stops[stops.length - 1] || null;
  const pickList = catalog
    .filter((s) => !used.has(s.id))
    .filter((s) => !pickQ.trim() || `${s.name} ${s.code} ${s.landmark || ""}`.toLowerCase().includes(pickQ.trim().toLowerCase()))
    .map((s) => ({ s, m: last ? distanceMeters(last, s) : campus ? distanceMeters(campus, s) : 0 }))
    .sort((a, b) => a.m - b.m);
  const pickPaged = usePaged(pickList, 40);

  const points = useMemo(() => [...stops, ...(campus ? [campus] : [])].filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude)), [stops, campus]);
  const roadKey = points.map((p) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`).join(";");
  const road = useQuery({
    queryKey: ["ta", "road", roadKey],
    enabled: step === 2 && points.length >= 2,
    staleTime: 10 * 60_000,
    queryFn: () => fetchRoadPath("drive", points),
  });
  const distanceKm = road.data?.distanceMeters != null ? Math.round(road.data.distanceMeters / 100) / 10 : null;
  const durationMins = road.data?.durationSeconds != null ? Math.round(road.data.durationSeconds / 60) : null;

  const save = useAction((body: Record<string, unknown>) => api.put<{ id?: string }>("/api/transport-admin/routes", body), {
    invalidate: [taKeys.fleetPlan, taKeys.demand, taKeys.fares, taKeys.fleetAreas],
    clientState: true,
  });

  const nextFromDetails = () => {
    if (name.trim().length < 2) return setError("Enter the route name (at least 2 letters).");
    if (!code.trim()) return setError("Enter the route code.");
    if (!campus) return setError("Choose the campus.");
    setError(null);
    setStep(1);
  };
  const nextFromStops = () => {
    if (stops.length === 0) return setError("Add at least one stop before the campus.");
    setError(null);
    setStep(2);
  };
  const submit = () => {
    if (!campus || !cs.data) return;
    const body = buildCorridorSave({
      routeId: route?.id ?? null,
      name,
      code,
      campus,
      restZoneId: restZoneId || null,
      stops,
      catalog: cs.data.stops,
      distanceKm,
      durationMins,
      color: route?.color,
      description: route?.description,
      isActive: route?.isActive,
    });
    save.mutate(body, {
      onSuccess: (r) => {
        const id = route?.id || r?.id;
        if (id) router.replace(to(`routes/corridors/${encodeURIComponent(id)}`));
        else router.back();
      },
      onError: (e) => setError(errorText(e, "Could not save the corridor.")),
    });
  };

  const openNewStop = () => {
    const start: LatLng | null = last ? { latitude: last.latitude + 0.002, longitude: last.longitude } : campus ? { latitude: campus.latitude + 0.004, longitude: campus.longitude } : null;
    setEditing({
      index: null,
      stop: { id: `studio-stop-${Date.now()}`, name: "", code: newStopCode(stops.length + 1), latitude: start?.latitude ?? NaN, longitude: start?.longitude ?? NaN, landmark: "", zoneId: zones[0]?.id, zoneCode: zones[0]?.code, isBusMergeStop: false, dwellMinutes: 2 },
    });
  };

  if (routeId && cs.data && !route) {
    return (
      <Screen>
        <Card>
          <EmptyState icon={<RouteIcon size={22} color={colors.mutedForeground} />} title="Corridor not found" description="It may have been deleted." />
        </Card>
      </Screen>
    );
  }
  if (route?.routeKind === "INTER_CAMPUS") {
    return (
      <Screen>
        <Alert tone="info">Only a super admin can create or edit inter-campus routes.</Alert>
      </Screen>
    );
  }

  return (
    <Screen onRefresh={() => Promise.all([cs.refetch(), depots.refetch()])}>
      <Stack.Screen options={{ title: route ? `Edit ${route.name}` : "Create route" }} />
      {flash}
      <Steps steps={STEPS} current={step} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!cs.data ? <Skeleton lines={3} /> : null}

      {cs.data && step === 0 ? (
        <>
          <Field label="Route name">
            <Input value={name} onChangeText={setName} placeholder="Ganna Centre corridor" />
          </Field>
          <Field label="Code" hint="Short, unique on your campus.">
            <Input value={code} onChangeText={setCode} autoCapitalize="characters" placeholder="R12" maxLength={40} />
          </Field>
          {campuses.length > 1 && !route ? <Chips label="Campus" value={campusId} onChange={(id) => (setCampusId(id), setRestZoneId(""))} options={campuses.map((c) => ({ value: c.id, label: c.name }))} /> : null}
          {campus ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>The route ends at {campus.name}. Evening runs drive it the other way.</Text> : null}
          <Card>
            <SectionHead title="Depot" subtitle="Where the route's buses sleep and start their morning runs." />
            <OptionPicker
              label="Depot"
              value={restZoneId}
              onChange={setRestZoneId}
              options={[{ value: "", label: "No depot", hint: "Buses sleep at the campus parking" }, ...campusDepots.map((d) => ({ value: d.id, label: d.name, hint: [d.code, d.fleetCapacity != null ? `${d.fleetCapacity} buses fit` : null].filter(Boolean).join(" · ") }))]}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button style={{ flex: 1 }} variant="secondary" label="Add depot" icon={<Warehouse size={16} color={colors.foreground} />} onPress={() => setDepotForm({ open: true, depot: null })} />
              {restZoneId ? (
                <Button style={{ flex: 1 }} variant="secondary" label="Edit depot" onPress={() => setDepotForm({ open: true, depot: campusDepots.find((d) => d.id === restZoneId) || null })} />
              ) : null}
            </View>
          </Card>
          <Button size="lg" label="Next: stops" onPress={nextFromDetails} />
        </>
      ) : null}

      {cs.data && step === 1 ? (
        <>
          <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Stops in order from the far end towards campus. Use the arrows to change the order.</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button style={{ flex: 1 }} variant="secondary" label="Add stop" icon={<Plus size={16} color={colors.foreground} />} onPress={() => (setPickQ(""), setPickOpen(true))} />
            <Button style={{ flex: 1 }} variant="secondary" label="New stop on the map" icon={<MapPin size={16} color={colors.foreground} />} onPress={openNewStop} />
          </View>
          {stops.length > 1 ? <Button variant="ghost" label="Reverse the order" icon={<ArrowUpDown size={16} color={colors.foreground} />} onPress={() => setStops((s) => s.slice().reverse())} /> : null}
          {stops.length === 0 ? (
            <Card>
              <EmptyState icon={<MapPin size={22} color={colors.mutedForeground} />} title="No stops yet" description="Add an existing stop or drop a new one on the map." />
            </Card>
          ) : null}
          {stops.map((s, i) => (
            <Card key={s.id}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={[TYPE.sectionTitle, { color: colors.primary, width: 26 }]}>{i + 1}</Text>
                <Pressable style={{ flex: 1 }} onPress={() => setEditing({ index: i, stop: { ...s } })} accessibilityRole="button" accessibilityLabel={`Edit stop ${s.name}`}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{s.name}</Text>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                    {[s.landmark, s.zoneCode, isDraftId(s.id) ? "New" : null].filter(Boolean).join(" · ") || "Tap to edit"}
                  </Text>
                </Pressable>
                {s.isBusMergeStop ? <Badge tone="amber">Merge</Badge> : null}
              </View>
              <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
                <IconButton label={`Move ${s.name} up`} icon={<ArrowUp size={18} color={colors.foreground} />} disabled={i === 0} onPress={() => setStops((l) => moveStop(l, i, -1))} />
                <IconButton label={`Move ${s.name} down`} icon={<ArrowDown size={18} color={colors.foreground} />} disabled={i === stops.length - 1} onPress={() => setStops((l) => moveStop(l, i, 1))} />
                <IconButton label={`Edit ${s.name}`} icon={<Pencil size={18} color={colors.foreground} />} onPress={() => setEditing({ index: i, stop: { ...s } })} />
                <IconButton label={`Remove ${s.name} from the route`} icon={<Trash2 size={18} color={colors.danger} />} onPress={() => setStops((l) => l.filter((_, j) => j !== i))} />
              </View>
            </Card>
          ))}
          {campus ? (
            <Card>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={[TYPE.sectionTitle, { color: colors.primary, width: 26 }]}>{stops.length + 1}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{campus.name}</Text>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Campus, always the last stop</Text>
                </View>
              </View>
            </Card>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button style={{ flex: 1 }} variant="secondary" label="Back" onPress={() => setStep(0)} />
            <Button style={{ flex: 1 }} label="Next: review" onPress={nextFromStops} />
          </View>
        </>
      ) : null}

      {cs.data && step === 2 && campus ? (
        <>
          <View style={{ height: 300, borderRadius: RADII.card, overflow: "hidden", borderWidth: 1, borderColor: colors.border }}>
            <TransitMap stops={[...stops, { id: "campus", name: campus.name, latitude: campus.latitude, longitude: campus.longitude, landmark: "" } as any].map((s, i) => ({ id: `${s.id}-${i}`, name: s.name, latitude: s.latitude, longitude: s.longitude, badgeText: String(i + 1) }))} />
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Stat label="Stops" value={stops.length + 1} />
            <Stat label="Road km" value={road.isFetching ? "…" : distanceKm != null ? distanceKm : `~${straightKm(points)}`} />
            <Stat label="Minutes" value={road.isFetching ? "…" : durationMins != null ? durationMins : "Not set"} />
          </View>
          {!road.isFetching && distanceKm == null ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Road data is not available right now; the straight-line length is shown and the distance is not saved.</Text> : null}
          <Card>
            <KeyValue
              rows={[
                ["Name", name.trim()],
                ["Code", code.trim()],
                ["Campus", campus.name],
                ["Depot", campusDepots.find((d) => d.id === restZoneId)?.name || "No depot"],
                ["New stops", String(stops.filter((s) => isDraftId(s.id)).length)],
              ]}
            />
          </Card>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button style={{ flex: 1 }} variant="secondary" label="Back" onPress={() => setStep(1)} />
            <Button style={{ flex: 1 }} label={route ? "Save route" : "Create route"} loading={save.isPending} onPress={submit} />
          </View>
        </>
      ) : null}

      <FormSheet open={pickOpen} title="Add a stop" onClose={() => setPickOpen(false)}>
        <SearchField value={pickQ} onChange={setPickQ} placeholder="Stop name, code or landmark" />
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Nearest to {last ? last.name : campus?.name || "campus"} first.</Text>
        {pickList.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No other stops on this campus. Use “New stop on the map”.</Text> : null}
        {pickPaged.items.map(({ s, m }) => (
          <ListRow
            key={s.id}
            label={s.name}
            hint={[s.code, s.landmark, `${(m / 1000).toFixed(1)} km away`].filter(Boolean).join(" · ")}
            onPress={() => {
              setStops((l) => [...l, { id: s.id, name: s.name, code: s.code || "", latitude: Number(s.latitude), longitude: Number(s.longitude), landmark: s.landmark || "", zoneId: s.zoneId, zoneCode: s.zoneCode, isBusMergeStop: Boolean(s.isBusMergeStop), dwellMinutes: 2 }]);
              setPickOpen(false);
              show(`${s.name} added as stop ${stops.length + 1}.`);
            }}
          />
        ))}
        {pickPaged.more}
      </FormSheet>

      <StopEditor
        value={editing?.stop || null}
        isNew={editing?.index == null}
        zones={zones.map((z) => ({ id: z.id || z.code, code: z.code, name: z.name }))}
        campus={campus}
        others={stops.filter((_, i) => i !== editing?.index)}
        onClose={() => setEditing(null)}
        onSave={(s) => {
          if (!editing) return;
          if (editing.index == null) setStops((l) => [...l, s]);
          else setStops((l) => l.map((x, i) => (i === editing.index ? s : x)));
          setEditing(null);
        }}
      />
      <DepotForm
        open={depotForm.open}
        depot={depotForm.depot}
        campus={campus}
        near={stops[0] ? { latitude: stops[0].latitude, longitude: stops[0].longitude } : null}
        onClose={() => setDepotForm({ open: false, depot: null })}
        onSaved={(m, saved) => {
          show(m);
          if (saved?.id) setRestZoneId(saved.id);
          else if (!saved && depotForm.depot && depotForm.depot.id === restZoneId) setRestZoneId("");
        }}
      />
    </Screen>
  );
}

function StopEditor({
  value,
  isNew,
  zones,
  campus,
  others,
  onClose,
  onSave,
}: {
  value: DraftStop | null;
  isNew: boolean;
  zones: { id: string; code: string; name: string }[];
  campus: Campus | null;
  others: DraftStop[];
  onClose: () => void;
  onSave: (s: DraftStop) => void;
}) {
  const { colors } = useTheme();
  const [s, setS] = useState<DraftStop | null>(value);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setS(value);
    setError(null);
  }, [value]);
  const pos = s && Number.isFinite(s.latitude) && Number.isFinite(s.longitude) ? { latitude: s.latitude, longitude: s.longitude } : null;
  const submit = () => {
    if (!s) return;
    if (s.name.trim().length < 2) return setError("Enter the stop name (at least 2 letters).");
    if (!pos || (pos.latitude === 0 && pos.longitude === 0)) return setError("Place the stop on the map.");
    onSave({ ...s, name: s.name.trim(), landmark: s.landmark.trim() });
  };
  return (
    <FormSheet open={value != null} title={isNew ? "New stop" : `Edit ${value?.name || "stop"}`} onClose={onClose} primaryLabel={isNew ? "Add stop" : "Done"} onPrimary={submit}>
      {s ? (
        <>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {!isNew && !isDraftId(s.id) ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Changes to this stop are saved with the route and show on every route that uses it.</Text> : null}
          <Field label="Stop name">
            <Input value={s.name} onChangeText={(name) => setS({ ...s, name })} placeholder="Ganna Centre" />
          </Field>
          <Field label="Landmark (optional)">
            <Input value={s.landmark} onChangeText={(landmark) => setS({ ...s, landmark })} placeholder="Near the petrol pump" />
          </Field>
          {zones.length ? (
            <OptionPicker
              label="Fee zone"
              value={s.zoneId || ""}
              onChange={(id) => {
                const z = zones.find((x) => x.id === id);
                setS({ ...s, zoneId: z?.id, zoneCode: z?.code });
              }}
              options={zones.map((z) => ({ value: z.id, label: z.name, hint: z.code }))}
            />
          ) : null}
          <ToggleRow label="Merge stop" description="Buses on different routes can meet here and combine riders." value={s.isBusMergeStop} onChange={(isBusMergeStop) => setS({ ...s, isBusMergeStop })} />
          <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Place on the map</Text>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Tap the map or drag the red pin to where the bus stops. The other stops of the route are shown as dots.</Text>
          <PinField
            value={pos}
            onChange={(p) => p && setS({ ...s, latitude: p.latitude, longitude: p.longitude })}
            onError={setError}
            radiusM={100}
            reference={campus ? { latitude: campus.latitude, longitude: campus.longitude, label: campus.name } : null}
            others={others.map((o) => ({ id: o.id, label: o.name, latitude: o.latitude, longitude: o.longitude }))}
          />
        </>
      ) : null}
    </FormSheet>
  );
}
