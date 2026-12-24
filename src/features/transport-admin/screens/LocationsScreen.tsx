/**
 * Campus locations (web /transport-admin/routes/locations: CampusLocationsManager + FleetAreasPanel): campuses
 * (added by a super admin, edited by administrators, so read-only here), and the bus areas: campus gate,
 * campus parking (draggable pin that starts about 150 m north of the gate), depots with capacity and the
 * empty-drive time to campus. GET/PATCH/POST /api/transport-admin/fleet-areas; depots /api/rest-zones.
 */
import { useState } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Building2, MapPin, ParkingSquare, Plus, RefreshCw, Warehouse } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen, Skeleton, WithInfo } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction, useClientState, useRestZones } from "../api";
import { errorText, KeyValue, SectionHead, useFlash } from "../components/controls";
import { DepotForm } from "../components/DepotForm";
import { FormSheet } from "../components/FormSheet";
import { PinField } from "../components/PinField";
import { PARKING_START_OFFSET_DEG, type LatLng } from "../components/pin-picker-shared";
import type { RestZone } from "../types";

const MIN_RADIUS = { GATE: 200, PARKING: 100, DEPOT: 150 };

interface DepotPlace {
  id: string;
  name: string;
  code: string;
  latitude: number;
  longitude: number;
  radiusM: number;
  capacity: number | null;
  hasPolygon: boolean;
  routes: number;
  homeBuses: number;
  drive: { distanceM: number; durationMin: number; updatedAt: string } | null;
}
interface CampusPlaces {
  campus: {
    id: string;
    name: string;
    gate: { latitude: number | null; longitude: number | null; radiusM: number; hasPolygon: boolean };
    parking: { latitude: number | null; longitude: number | null; radiusM: number; capacity: number | null; hasPolygon: boolean };
  };
  depots: DepotPlace[];
}
type Editing = { kind: "GATE"; campus: CampusPlaces["campus"] } | { kind: "PARKING"; campus: CampusPlaces["campus"] } | { kind: "DEPOT"; depot: DepotPlace };

export function LocationsScreen() {
  const { colors } = useTheme();
  const cs = useClientState();
  const restZones = useRestZones();
  const areas = useQuery({ queryKey: taKeys.fleetAreas, queryFn: async () => (await api.get<{ places: CampusPlaces[] }>("/api/transport-admin/fleet-areas")).places || [] });
  const [flash, show] = useFlash();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [pos, setPos] = useState<LatLng | null>(null);
  const [radius, setRadius] = useState("");
  const [capacity, setCapacity] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [depotForm, setDepotForm] = useState<{ open: boolean; depot: RestZone | null; campusId: string | null }>({ open: false, depot: null, campusId: null });
  const save = useAction((body: Record<string, unknown>) => api.patch("/api/transport-admin/fleet-areas", body), { invalidate: [taKeys.fleetAreas], clientState: true });
  const times = useAction((campusId: string) => api.post<{ done: number; failed?: string[] }>("/api/transport-admin/fleet-areas", { action: "DRIVE_TIMES", campusId }), { invalidate: [taKeys.fleetAreas] });

  const open = (e: Editing) => {
    setError(null);
    setEditing(e);
    if (e.kind === "GATE") {
      setRadius(String(e.campus.gate.radiusM));
      setCapacity("");
    } else if (e.kind === "PARKING") {
      const { parking, gate } = e.campus;
      setPos(
        parking.latitude != null && parking.longitude != null
          ? { latitude: parking.latitude, longitude: parking.longitude }
          : gate.latitude != null && gate.longitude != null
            ? { latitude: Number((gate.latitude + PARKING_START_OFFSET_DEG).toFixed(6)), longitude: gate.longitude }
            : null
      );
      setRadius(String(parking.radiusM));
      setCapacity(parking.capacity != null ? String(parking.capacity) : "");
    } else {
      setRadius(String(e.depot.radiusM));
      setCapacity(e.depot.capacity != null ? String(e.depot.capacity) : "");
    }
  };
  const min = editing ? MIN_RADIUS[editing.kind] : 100;
  const submit = () => {
    if (!editing) return;
    const r = Math.round(Number(radius));
    if (!Number.isFinite(r) || r < min) return setError(`The area must be at least ${min} m (GPS is often 20–50 m off).`);
    const cap = capacity === "" ? undefined : Math.round(Number(capacity));
    let body: Record<string, unknown>;
    if (editing.kind === "GATE") body = { target: "CAMPUS", campusId: editing.campus.id, gateRadiusM: r };
    else if (editing.kind === "DEPOT") body = { target: "DEPOT", restZoneId: editing.depot.id, radiusM: r, ...(cap !== undefined ? { capacity: cap } : {}) };
    else {
      if (!pos) return setError("Place the parking area on the map, or use your current position.");
      body = { target: "CAMPUS", campusId: editing.campus.id, parking: { latitude: pos.latitude, longitude: pos.longitude, radiusM: r, capacity: cap ?? 0 } };
    }
    setError(null);
    save.mutate(body, {
      onSuccess: () => {
        setEditing(null);
        show("Area saved.");
      },
      onError: (e) => setError(errorText(e, "Could not save the area.")),
    });
  };
  const campuses = cs.data?.campuses || [];
  return (
    <Screen onRefresh={() => Promise.all([cs.refetch(), areas.refetch(), restZones.refetch()])}>
      {flash}
      <WithInfo label="Campus locations" info={{ text: "A super admin adds campuses. Administrators edit their details." }}>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Your campuses and bus areas.</Text>
      </WithInfo>
      <QueryState query={cs} skeleton={<Skeleton lines={1} height={140} />}>
        {() =>
          campuses.length === 0 ? (
            <Card>
              <EmptyState icon={<Building2 size={22} color={colors.mutedForeground} />} title="No campuses yet" description="You have no campus yet. Ask your administrator to assign your campus on Accounts and roles." />
            </Card>
          ) : (
            <>
              {campuses.map((c) => (
                <Card key={c.id}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Building2 size={18} color={colors.primary} />
                    <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]}>{c.name}</Text>
                    <Badge tone={c.isActive !== false ? "green" : "red"}>{c.isActive !== false ? "Active" : "Inactive"}</Badge>
                  </View>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{c.address || c.landmark || "Address not set"}</Text>
                  <KeyValue
                    rows={[
                      ["Code", c.code],
                      ["GPS", `${Number(c.latitude).toFixed(4)}, ${Number(c.longitude).toFixed(4)}`],
                      ["Fleet", c.fleetCapacity != null ? `${c.fleetCapacity} buses` : "Not set"],
                      ["Bays", c.parkingBays != null ? `${c.parkingBays} bays` : "Not set"],
                      ["Geofence", c.geofenceRadiusMeters != null ? `${c.geofenceRadiusMeters} m` : "Not set"],
                    ]}
                  />
                </Card>
              ))}
            </>
          )
        }
      </QueryState>

      <SectionHead title="Bus areas" info={{ text: "A bus counts as at a place anywhere inside its area, so GPS error does not hide a parked bus." }} />
      <QueryState query={areas} skeleton={<Skeleton lines={2} height={120} />}>
        {(places) =>
          places.map((p) => {
            const campus = campuses.find((c) => c.id === p.campus.id) || null;
            return (
              <Card key={p.campus.id}>
                <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{p.campus.name}</Text>
                <AreaRow icon={<MapPin size={18} color={colors.primary} />} title="Campus gate" lines={[`Area ${p.campus.gate.radiusM} m around the campus position${p.campus.gate.hasPolygon ? " (drawn shape)" : ""}`]} onEdit={() => open({ kind: "GATE", campus: p.campus })} />
                <AreaRow
                  icon={<ParkingSquare size={18} color={p.campus.parking.latitude == null ? colors.warning : colors.primary} />}
                  title="Campus parking"
                  warn={p.campus.parking.latitude == null}
                  lines={
                    p.campus.parking.latitude == null
                      ? ["Not set. Buses waiting between shifts are counted at the gate."]
                      : [`Area ${p.campus.parking.radiusM} m`, p.campus.parking.capacity != null ? `${p.campus.parking.capacity} buses fit` : "Capacity not set"]
                  }
                  onEdit={() => open({ kind: "PARKING", campus: p.campus })}
                />
                <SectionHead title={`Rest depots (${p.depots.length})`} />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button style={{ flex: 1 }} variant="secondary" label="Add depot" icon={<Plus size={16} color={colors.foreground} />} onPress={() => setDepotForm({ open: true, depot: null, campusId: p.campus.id })} />
                  <Button
                    style={{ flex: 1 }}
                    variant="secondary"
                    label="Drive times"
                    icon={<RefreshCw size={16} color={colors.foreground} />}
                    loading={times.isPending && times.variables === p.campus.id}
                    disabled={!p.depots.length}
                    onPress={() =>
                      times.mutate(p.campus.id, {
                        onSuccess: (d) => show(d?.failed?.length ? `${d.done} depots done. ${d.failed.join("; ")}` : `Drive times worked out for ${d?.done ?? 0} depots.`, d?.failed?.length ? "warning" : "success"),
                        onError: (e) => show(errorText(e, "Could not work out the drive times."), "danger"),
                      })
                    }
                  />
                </View>
                {p.depots.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No depot yet.</Text> : null}
                {p.depots.map((d) => (
                  <AreaRow
                    key={d.id}
                    icon={<Warehouse size={18} color={d.drive ? colors.primary : colors.warning} />}
                    title={d.name}
                    warn={!d.drive}
                    badge={d.capacity != null && d.homeBuses > d.capacity ? <Badge tone="amber">{`Over by ${d.homeBuses - d.capacity}`}</Badge> : undefined}
                    lines={[
                      `Area ${d.radiusM} m · ${d.capacity != null ? `${d.capacity} buses fit` : "capacity not set"}`,
                      `${d.routes} ${d.routes === 1 ? "route" : "routes"} · ${d.homeBuses} ${d.homeBuses === 1 ? "bus sleeps" : "buses sleep"} here`,
                      d.drive ? `${d.drive.durationMin} min, ${(d.drive.distanceM / 1000).toFixed(1)} km to campus` : "Drive time not worked out",
                    ]}
                    onEdit={() => open({ kind: "DEPOT", depot: d })}
                    extra={
                      <Button
                        variant="ghost"
                        label="Name and place"
                        onPress={() => {
                          const rz = (restZones.data || []).find((z) => z.id === d.id) || { id: d.id, name: d.name, code: d.code, latitude: d.latitude, longitude: d.longitude, fleetCapacity: d.capacity, campusId: p.campus.id };
                          setDepotForm({ open: true, depot: rz, campusId: campus?.id || p.campus.id });
                        }}
                      />
                    }
                  />
                ))}
              </Card>
            );
          })
        }
      </QueryState>

      <FormSheet
        open={editing != null}
        title={editing?.kind === "GATE" ? "Campus gate area" : editing?.kind === "PARKING" ? "Campus parking area" : editing ? `${editing.depot.name} area` : "Area"}
        onClose={() => setEditing(null)}
        primaryLabel="Save area"
        onPrimary={submit}
        primaryLoading={save.isPending}
      >
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {editing?.kind === "PARKING" ? (
          <>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
              {editing.campus.parking.latitude == null ? "The pin starts near the campus gate. " : ""}Drag the pin, or tap the map, to the middle of the parking area. The circle shows the area.
            </Text>
            <PinField
              value={pos}
              onChange={setPos}
              onError={setError}
              radiusM={Math.max(min, Number(radius) || min)}
              reference={editing.campus.gate.latitude != null && editing.campus.gate.longitude != null ? { latitude: editing.campus.gate.latitude, longitude: editing.campus.gate.longitude, label: "Gate" } : null}
            />
          </>
        ) : null}
        <Field label="Area size (metres from the centre)" hint={`At least ${min} m (GPS is often 20–50 m off).`}>
          <Input value={radius} onChangeText={(t) => setRadius(t.replace(/[^0-9]/g, ""))} keyboardType="number-pad" />
        </Field>
        {editing && editing.kind !== "GATE" ? (
          <Field label="Buses that fit">
            <Input value={capacity} onChangeText={(t) => setCapacity(t.replace(/[^0-9]/g, ""))} keyboardType="number-pad" />
          </Field>
        ) : null}
      </FormSheet>

      <DepotForm
        open={depotForm.open}
        depot={depotForm.depot}
        campus={campuses.find((c) => c.id === depotForm.campusId) || null}
        onClose={() => setDepotForm({ open: false, depot: null, campusId: null })}
        onSaved={(m) => show(m)}
      />
    </Screen>
  );
}

function AreaRow({ icon, title, lines, onEdit, warn, badge, extra }: { icon: React.ReactNode; title: string; lines: string[]; onEdit: () => void; warn?: boolean; badge?: React.ReactNode; extra?: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ borderWidth: 1, borderColor: warn ? colors.warningBorder : colors.border, borderRadius: 12, padding: 12, gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {icon}
        <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{title}</Text>
        {badge}
      </View>
      {lines.map((l, i) => (
        <Text key={i} style={[TYPE.label, { color: colors.mutedForeground }]}>
          {l}
        </Text>
      ))}
      <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
        {extra}
        <Button variant="secondary" label="Edit area" onPress={onEdit} />
      </View>
    </View>
  );
}
