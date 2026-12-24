/**
 * Inter-campus routes (web: /super-admin/routes, SuperAdminInterCampusRoutesView + TransitStudioMap).
 * The web's drag-and-drop studio becomes a step-by-step form on the phone: pick the two campuses, add stops
 * from the catalog or drop new ones on the map, see the road-snapped line, then save.
 */
import { useEffect, useMemo, useState } from "react";
import { Alert as RNAlert, Text, View } from "react-native";
import { router } from "expo-router";
import { ArrowDown, ArrowRight, ArrowUp, Building2, MapPin, Plus, Route as RouteIcon, Trash2, X } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Skeleton, WithInfo } from "@/components/ui";
import { TransitMap } from "@/components/TransitMap";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { fetchRoadPath } from "@/lib/directions";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import type { Campus, Stop } from "@/features/admin/schemas";
import { MapPinPicker, type LatLng } from "@/features/admin/shared/MapPinPicker";
import { InfoLine, Muted, SearchInput, SelectField, Sheet, errorText, useNotice } from "@/features/admin/shared/ui";
import { useDeleteInterCampusRoute, useInterCampusRoutes, useSaveInterCampusRoute } from "../api";
import type { InterCampusRoute, RoutesData } from "../schemas";
import { NEW_STOP_PREFIX, buildRoutePayload, distanceMeters, isCampusTerminalStop, resolveCampusTerminalStop, type CorridorStop } from "./corridor";

export function RoutesScreen() {
  const query = useInterCampusRoutes();
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryState query={query} skeleton={<Skeleton lines={3} height={120} />}>
        {(data) => <Routes data={data} />}
      </QueryState>
    </Screen>
  );
}

interface Draft {
  id?: string;
  name: string;
  code: string;
  originId: string;
  destinationId: string;
  stops: CorridorStop[];
}

function Routes({ data }: { data: RoutesData }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const notice = useNotice();
  const [draft, setDraft] = useState<Draft | null>(null);
  const campusName = useMemo(() => new Map(data.campuses.map((c) => [c.id, c.name])), [data.campuses]);
  const stopById = useMemo(() => new Map(data.stops.map((s) => [s.id, s])), [data.stops]);

  const openCreate = () => {
    const a = data.campuses[0];
    const b = data.campuses.find((c) => c.id !== a?.id);
    setDraft({ name: "", code: "", originId: a?.id ?? "", destinationId: b?.id ?? "", stops: [] });
  };
  const openEdit = (r: InterCampusRoute) => {
    const origin = data.campuses.find((c) => c.id === (r.originCampusId || r.campusId));
    const dest = data.campuses.find((c) => c.id === r.destinationCampusId);
    const ordered = [...r.stops].sort((x, y) => (x.stopOrder ?? 0) - (y.stopOrder ?? 0));
    const mids: CorridorStop[] = [];
    for (const rs of ordered) {
      const s = stopById.get(rs.stopId);
      if (!s) continue;
      if ((origin && isCampusTerminalStop(s, origin)) || (dest && isCampusTerminalStop(s, dest))) continue;
      mids.push({ id: s.id, name: s.name, code: s.code, latitude: s.latitude, longitude: s.longitude, landmark: s.landmark, isNew: false });
    }
    setDraft({ id: r.id, name: r.name, code: r.code, originId: origin?.id ?? "", destinationId: dest?.id ?? "", stops: mids });
  };

  if (data.campuses.length < 2)
    return (
      <Card>
        <EmptyState
          icon={<Building2 size={24} color={colors.mutedForeground} />}
          title="Need at least two campuses"
          description="Add at least two campuses before creating an inter-campus route."
          action={<Button variant="secondary" label="Go to campuses" onPress={() => router.push(to("campuses"))} />}
        />
      </Card>
    );

  return (
    <>
      <View style={{ gap: SPACING.xs }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>Inter-campus routes</Text>
        <WithInfo label="Inter-campus routes" info={{ text: "Inter-campus trips use these corridors, or create a direct one when none exists." }}>
          <Muted>Shuttle corridors between campuses.</Muted>
        </WithInfo>
      </View>
      {notice.node}
      <Button label="Create route" icon={<Plus size={18} color={colors.primaryForeground} />} onPress={openCreate} />
      {data.routes.length === 0 ? (
        <Card>
          <EmptyState icon={<RouteIcon size={24} color={colors.mutedForeground} />} title="No inter-campus routes yet" description="Create a corridor between two campuses." />
        </Card>
      ) : (
        data.routes.map((r) => {
          const mids = Math.max(0, r.stops.length - 2);
          return (
            <Card key={r.id}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACING.sm }}>
                <Text style={[TYPE.sectionTitle, { color: colors.foreground, flexShrink: 1 }]}>{r.name}</Text>
                <Badge tone={r.isActive === false ? "neutral" : "green"}>{r.isActive === false ? "Switched off" : "Active"}</Badge>
              </View>
              {r.code ? <Muted>Code {r.code}</Muted> : null}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{campusName.get(r.originCampusId || r.campusId || "") || "Origin not set"}</Text>
                <ArrowRight size={14} color={colors.mutedForeground} />
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{campusName.get(r.destinationCampusId || "") || "Destination not set"}</Text>
              </View>
              <InfoLine label="Stops between campuses" value={String(mids)} />
              <InfoLine label="Distance" value={r.totalDistanceKm ? `${r.totalDistanceKm} km` : "Not set"} />
              <InfoLine label="Travel time" value={r.estimatedDurationMins ? `${r.estimatedDurationMins} min` : "Not set"} />
              <Button variant="secondary" label="Edit route" onPress={() => openEdit(r)} />
            </Card>
          );
        })
      )}
      {draft ? (
        <RouteSheet
          draft={draft}
          setDraft={setDraft}
          data={data}
          onDone={(t) => {
            setDraft(null);
            notice.show("success", t);
          }}
        />
      ) : null}
    </>
  );
}

function RouteSheet({ draft, setDraft, data, onDone }: { draft: Draft; setDraft: (d: Draft | null) => void; data: RoutesData; onDone: (t: string) => void }) {
  const { colors } = useTheme();
  const save = useSaveInterCampusRoute();
  const del = useDeleteInterCampusRoute();
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<"existing" | "new" | null>(null);
  const [road, setRoad] = useState<{ km: number | null; mins: number | null; loading: boolean }>({ km: null, mins: null, loading: false });
  const [kmText, setKmText] = useState("");
  const [minsText, setMinsText] = useState("");
  const origin = data.campuses.find((c) => c.id === draft.originId) ?? null;
  const dest = data.campuses.find((c) => c.id === draft.destinationId) ?? null;
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });

  const points = useMemo(() => {
    if (!origin || !dest) return [];
    const o = resolveCampusTerminalStop(origin, data.stops).stop;
    const d = resolveCampusTerminalStop(dest, data.stops).stop;
    return [o, ...draft.stops, d].map((s) => ({ id: s.id, name: s.name, latitude: s.latitude, longitude: s.longitude }));
  }, [origin, dest, draft.stops, data.stops]);
  const pointsKey = points.map((p) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`).join(";");

  useEffect(() => {
    if (points.length < 2) return;
    let live = true;
    setRoad((r) => ({ ...r, loading: true }));
    void fetchRoadPath("drive", points).then((res) => {
      if (!live) return;
      const km = res?.distanceMeters != null ? Math.round(res.distanceMeters / 100) / 10 : null;
      const mins = res?.durationSeconds != null ? Math.round(res.durationSeconds / 60) : null;
      setRoad({ km, mins, loading: false });
      if (km != null) setKmText(String(km));
      if (mins != null) setMinsText(String(mins));
    });
    return () => {
      live = false;
    };
  }, [pointsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= draft.stops.length) return;
    const next = [...draft.stops];
    [next[i], next[j]] = [next[j], next[i]];
    set({ stops: next });
  };

  const submit = () => {
    setError(null);
    if (draft.name.trim().length < 2) return setError("Enter a route name.");
    if (!origin || !dest || origin.id === dest.id) return setError("Choose different origin and destination campuses.");
    const km = kmText.trim() ? Number(kmText) : road.km;
    const mins = minsText.trim() ? Number(minsText) : road.mins;
    if (km != null && !(km >= 0 && km <= 1000)) return setError("Distance must be between 0 and 1000 km.");
    if (mins != null && !(mins >= 0 && mins <= 1440)) return setError("Travel time must be between 0 and 1440 minutes.");
    const body = buildRoutePayload({
      routeId: draft.id,
      name: draft.name.trim(),
      code: draft.code.trim().toUpperCase(),
      origin,
      destination: dest,
      catalogStops: data.stops,
      intermediate: draft.stops,
      distanceKm: km ?? null,
      durationMins: mins ?? null,
    });
    save.mutate(body, {
      onSuccess: () => onDone(draft.id ? `Inter-campus route "${body.name}" updated.` : `Inter-campus route "${body.name}" created.`),
      onError: (e) => setError(errorText(e, "Could not save inter-campus route.")),
    });
  };

  const remove = () =>
    RNAlert.alert(`Delete "${draft.name || "route"}"?`, "Future trips on this route must be cancelled first. Routes with past trips are switched off instead.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete route",
        style: "destructive",
        onPress: () =>
          del.mutate(draft.id!, {
            onSuccess: (r) => onDone(r?.deactivated ? `Inter-campus route "${draft.name}" switched off.` : `Inter-campus route "${draft.name}" deleted.`),
            onError: (e) => setError(errorText(e, "Could not delete inter-campus route.")),
          }),
      },
    ]);

  const campusOptions = data.campuses.map((c) => ({ value: c.id, label: c.name }));

  // Pickers open on top of this sheet (nested modals present reliably on iOS; swapping them does not).
  const sub =
    picking === "existing" ? (
      <ExistingStopPicker
        stops={data.stops}
        exclude={new Set(draft.stops.map((s) => s.id))}
        origin={origin}
        destination={dest}
        onClose={() => setPicking(null)}
        onPick={(s) => {
          set({ stops: [...draft.stops, { id: s.id, name: s.name, code: s.code, latitude: s.latitude, longitude: s.longitude, landmark: s.landmark, isNew: false }] });
          setPicking(null);
        }}
      />
    ) : picking === "new" ? (
      <NewStopSheet
        start={origin && dest ? { latitude: (origin.latitude + dest.latitude) / 2, longitude: (origin.longitude + dest.longitude) / 2 } : null}
        onClose={() => setPicking(null)}
        onAdd={(s) => {
          set({ stops: [...draft.stops, s] });
          setPicking(null);
        }}
      />
    ) : null;

  return (
    <Sheet
      open
      onClose={() => setDraft(null)}
      title={draft.id ? "Edit inter-campus route" : "Create inter-campus route"}
      footer={
        <>
          <Button variant="secondary" label="Cancel" style={{ flex: 1 }} onPress={() => setDraft(null)} />
          <Button label="Save corridor" style={{ flex: 1 }} loading={save.isPending} onPress={submit} />
        </>
      }
    >
      <Field label="Route name">
        <Input value={draft.name} onChangeText={(v) => set({ name: v })} placeholder="Dehradun ⇄ Bhimtal shuttle" accessibilityLabel="Route name" />
      </Field>
      <Field label="Route code">
        <Input value={draft.code} onChangeText={(v) => set({ code: v.toUpperCase() })} autoCapitalize="characters" autoCorrect={false} placeholder="IC-DDN-BTL" accessibilityLabel="Route code" />
      </Field>
      <Field label="Origin campus">
        <SelectField
          accessibilityLabel="Origin campus"
          value={draft.originId}
          options={campusOptions}
          onChange={(v) => set({ originId: v, destinationId: v === draft.destinationId ? data.campuses.find((c) => c.id !== v)?.id ?? "" : draft.destinationId })}
        />
      </Field>
      <Field label="Destination campus">
        <SelectField accessibilityLabel="Destination campus" value={draft.destinationId} options={campusOptions.filter((o) => o.value !== draft.originId)} onChange={(v) => set({ destinationId: v })} />
      </Field>

      {points.length >= 2 ? (
        <View style={{ height: 240, borderRadius: RADII.card, overflow: "hidden", borderWidth: 1, borderColor: colors.border }}>
          <TransitMap style={{ flex: 1 }} stops={points} routeColor="#2563EB" />
        </View>
      ) : null}

      <View style={{ gap: SPACING.sm }}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Stops between campuses ({draft.stops.length})</Text>
        <Muted>The bus starts at the origin campus gate and ends at the destination gate. Add stops in the order the bus reaches them.</Muted>
        {draft.stops.map((s, i) => (
          <View key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: SPACING.xs, padding: SPACING.sm, borderWidth: 1, borderColor: colors.border, borderRadius: RADII.control, backgroundColor: colors.card }}>
            <Text style={[TYPE.bodyStrong, { color: colors.primary, width: 24, textAlign: "center" }]}>{i + 1}</Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                {s.name}
              </Text>
              <Muted>{s.isNew ? "New stop" : s.code || s.landmark || "Existing stop"}</Muted>
            </View>
            <IconButton label={`Move ${s.name} up`} variant="ghost" disabled={i === 0} icon={<ArrowUp size={16} color={colors.foreground} />} onPress={() => move(i, -1)} />
            <IconButton label={`Move ${s.name} down`} variant="ghost" disabled={i === draft.stops.length - 1} icon={<ArrowDown size={16} color={colors.foreground} />} onPress={() => move(i, 1)} />
            <IconButton label={`Remove ${s.name}`} variant="ghost" icon={<X size={16} color={colors.danger} />} onPress={() => set({ stops: draft.stops.filter((x) => x.id !== s.id) })} />
          </View>
        ))}
        <View style={{ flexDirection: "row", gap: SPACING.sm }}>
          <Button variant="secondary" label="Add existing stop" style={{ flex: 1 }} icon={<Plus size={16} color={colors.foreground} />} onPress={() => setPicking("existing")} />
          <Button variant="secondary" label="New stop on map" style={{ flex: 1 }} icon={<MapPin size={16} color={colors.foreground} />} onPress={() => setPicking("new")} />
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: SPACING.sm }}>
        <View style={{ flex: 1 }}>
          <Field label="Distance (km)" hint={road.loading ? "Measuring the road…" : road.km != null ? `Road: ${road.km} km` : "Road distance not available"}>
            <Input value={kmText} onChangeText={(v) => setKmText(v.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" accessibilityLabel="Distance in kilometres" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Travel time (min)" hint={road.mins != null ? `Road: ${road.mins} min` : undefined}>
            <Input value={minsText} onChangeText={(v) => setMinsText(v.replace(/[^0-9]/g, ""))} keyboardType="number-pad" accessibilityLabel="Travel time in minutes" />
          </Field>
        </View>
      </View>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {draft.id ? <Button variant="danger" label="Delete route" loading={del.isPending} icon={<Trash2 size={16} color={colors.danger} />} onPress={remove} /> : null}
      {sub}
    </Sheet>
  );
}

function ExistingStopPicker({
  stops,
  exclude,
  origin,
  destination,
  onClose,
  onPick,
}: {
  stops: Stop[];
  exclude: Set<string>;
  origin: Campus | null;
  destination: Campus | null;
  onClose: () => void;
  onPick: (s: Stop) => void;
}) {
  const { colors } = useTheme();
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return stops
      .filter((x) => !exclude.has(x.id))
      .filter((x) => !(origin && isCampusTerminalStop(x, origin)) && !(destination && isCampusTerminalStop(x, destination)))
      .filter((x) => !s || x.name.toLowerCase().includes(s) || x.code.toLowerCase().includes(s) || (x.landmark ?? "").toLowerCase().includes(s))
      .map((x) => ({ stop: x, km: origin ? distanceMeters(x, origin) / 1000 : null }))
      .sort((a, b) => (a.km ?? 0) - (b.km ?? 0))
      .slice(0, 80);
  }, [stops, exclude, origin, destination, q]);
  return (
    <Sheet open onClose={onClose} title="Add existing stop" subtitle="Nearest to the origin campus first.">
      <SearchInput value={q} onChangeText={setQ} placeholder="Search stops" />
      {list.length === 0 ? <Muted>No stops match.</Muted> : null}
      {list.map(({ stop, km }) => (
        <Button key={stop.id} variant="secondary" style={{ justifyContent: "flex-start" }} onPress={() => onPick(stop)}>
          <View style={{ flex: 1, paddingVertical: 6 }}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
              {stop.name}
              {stop.code ? ` (${stop.code})` : ""}
            </Text>
            <Muted>{[stop.landmark, km != null ? `${km.toFixed(1)} km from origin` : null].filter(Boolean).join(" · ")}</Muted>
          </View>
        </Button>
      ))}
    </Sheet>
  );
}

function NewStopSheet({ start, onClose, onAdd }: { start: LatLng | null; onClose: () => void; onAdd: (s: CorridorStop) => void }) {
  const [pin, setPin] = useState<LatLng | null>(start);
  const [name, setName] = useState("");
  const [landmark, setLandmark] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    if (name.trim().length < 2) return setError("Enter the stop name.");
    if (!pin) return setError("Tap the map where the bus stops.");
    const code = name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .slice(0, 24);
    onAdd({ id: `${NEW_STOP_PREFIX}${Date.now().toString(36)}`, name: name.trim(), code, latitude: pin.latitude, longitude: pin.longitude, landmark: landmark.trim() || null, isNew: true });
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="New stop on the map"
      subtitle="Saved with the route."
      footer={
        <>
          <Button variant="secondary" label="Back" style={{ flex: 1 }} onPress={onClose} />
          <Button label="Add stop" style={{ flex: 1 }} onPress={add} />
        </>
      }
    >
      <Field label="Stop name">
        <Input value={name} onChangeText={setName} placeholder="Haldwani bus stand" accessibilityLabel="Stop name" />
      </Field>
      <Field label="Landmark (optional)">
        <Input value={landmark} onChangeText={setLandmark} placeholder="Opposite the petrol pump" accessibilityLabel="Landmark" />
      </Field>
      <MapPinPicker value={pin} label={name || "New stop"} onChange={setPin} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Sheet>
  );
}
