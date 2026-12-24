/**
 * Campuses (web: /super-admin/campuses, components/transport-admin/StaffCampusesView.tsx + StaffCampusForms.tsx).
 * Add, edit (map pin, geofence, depot) and delete campuses, and give each campus its administrator
 * (same call as Accounts: POST /api/super-admin/user-campus).
 */
import { useMemo, useState } from "react";
import { Alert as RNAlert, Text, View } from "react-native";
import { Building2, MapPin, Pencil, Phone, Plus, Trash2, UserCog } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Skeleton, Stat, WithInfo } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useCampuses, useDeleteCampus, useDirectory, useSaveCampus, useSetUserCampus, useStops, useZones, type CampusInput } from "@/features/admin/api";
import type { Campus, DirectoryUser } from "@/features/admin/schemas";
import { MapPinPicker } from "@/features/admin/shared/MapPinPicker";
import { InfoLine, Muted, SelectField, Sheet, StatCell, StatGrid, ToggleRow, errorText, useNotice } from "@/features/admin/shared/ui";

export function CampusesScreen() {
  const campuses = useCampuses();
  const zones = useZones();
  const stops = useStops();
  const directory = useDirectory();
  return (
    <Screen onRefresh={() => Promise.all([campuses.refetch(), zones.refetch(), stops.refetch(), directory.refetch()])}>
      <QueryState query={campuses} skeleton={<Skeleton lines={3} height={160} />}>
        {(data) => (
          <Campuses
            campuses={data.campuses}
            zoneCount={(id) => (zones.data ? zones.data.zones.filter((z) => z.campusId === id).length : null)}
            stopCount={(id) => (stops.data ? stops.data.stops.filter((s) => s.campusId === id).length : null)}
            totals={{ zones: zones.data?.zones.length ?? null, stops: stops.data?.stops.length ?? null }}
            admins={directory.data?.users.filter((u) => u.role === "admin") ?? null}
          />
        )}
      </QueryState>
    </Screen>
  );
}

interface FormState {
  id?: string;
  name: string;
  code: string;
  address: string;
  landmark: string;
  latitude: number | null;
  longitude: number | null;
  geofenceRadiusMeters: string;
  fleetCapacity: string;
  parkingBays: string;
  contactPhone: string;
  contactEmail: string;
  isActive: boolean;
}

function Campuses({
  campuses,
  zoneCount,
  stopCount,
  totals,
  admins,
}: {
  campuses: Campus[];
  zoneCount: (id: string) => number | null;
  stopCount: (id: string) => number | null;
  totals: { zones: number | null; stops: number | null };
  admins: DirectoryUser[] | null;
}) {
  const { colors } = useTheme();
  const notice = useNotice();
  const del = useDeleteCampus();
  const [form, setForm] = useState<FormState | null>(null);
  const [assigning, setAssigning] = useState<Campus | null>(null);
  const bays = campuses.reduce((a, c) => a + (Number(c.parkingBays) || 0), 0);
  const fleet = campuses.reduce((a, c) => a + (Number(c.fleetCapacity) || 0), 0);

  const openCreate = () =>
    setForm({
      name: "",
      code: "",
      address: "",
      landmark: "",
      latitude: null,
      longitude: null,
      geofenceRadiusMeters: "100",
      fleetCapacity: "40",
      parkingBays: "15",
      contactPhone: "+91 ",
      contactEmail: "",
      isActive: true,
    });
  const openEdit = (c: Campus) =>
    setForm({
      id: c.id,
      name: c.name,
      code: c.code,
      address: c.address || "",
      landmark: c.landmark || "",
      latitude: c.latitude,
      longitude: c.longitude,
      geofenceRadiusMeters: String(c.geofenceRadiusMeters || 100),
      fleetCapacity: String(c.fleetCapacity || 50),
      parkingBays: String(c.parkingBays || 16),
      contactPhone: c.contactPhone || "",
      contactEmail: c.contactEmail || "",
      isActive: c.isActive !== false,
    });

  const confirmDelete = (c: Campus) =>
    RNAlert.alert(`Delete ${c.name}?`, `${c.name} (${c.code}) will be removed.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete campus",
        style: "destructive",
        onPress: () =>
          del.mutate(c.id, {
            onSuccess: () => notice.show("success", `Campus ${c.name} removed.`),
            onError: (e) => notice.show("danger", `Could not delete the campus: ${errorText(e)}`),
          }),
      },
    ]);

  return (
    <>
      <View style={{ gap: SPACING.xs }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>Campuses</Text>
        <WithInfo label="Campuses" info={{ text: "Administrators manage the fee zones of their own campus." }}>
          <Muted>Add, edit and remove campuses.</Muted>
        </WithInfo>
      </View>
      {notice.node}
      <Button label="Add campus" icon={<Plus size={18} color={colors.primaryForeground} />} onPress={openCreate} />
      <StatGrid>
        <StatCell>
          <Stat label="Campuses" value={campuses.length} />
        </StatCell>
        <StatCell>
          <Stat label="Fare zones" value={totals.zones ?? "…"} />
        </StatCell>
        <StatCell>
          <Stat label="Stops" value={totals.stops ?? "…"} />
        </StatCell>
        <StatCell>
          <Stat label={`Depot bays (${fleet} max buses)`} value={bays} />
        </StatCell>
      </StatGrid>

      {campuses.length === 0 ? (
        <Card>
          <EmptyState icon={<Building2 size={24} color={colors.mutedForeground} />} title="No campuses yet" description="Add your first campus." />
        </Card>
      ) : (
        campuses.map((c) => {
          const campusAdmins = admins?.filter((a) => a.campusId === c.id) ?? null;
          const zc = zoneCount(c.id);
          const sc = stopCount(c.id);
          return (
            <Card key={c.id}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACING.sm }}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{c.name}</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    <Badge tone="brand">{c.code || "No code"}</Badge>
                    {c.isActive === false ? <Badge tone="amber">Not active</Badge> : <Badge tone="green">Active</Badge>}
                  </View>
                </View>
                <IconButton label={`Edit ${c.name}`} icon={<Pencil size={16} color={colors.foreground} />} onPress={() => openEdit(c)} />
                {campuses.length > 1 ? <IconButton label={`Delete ${c.name}`} icon={<Trash2 size={16} color={colors.danger} />} onPress={() => confirmDelete(c)} /> : null}
              </View>
              <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
                <MapPin size={16} color={colors.primary} style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{c.landmark || "Landmark not set"}</Text>
                  <Muted>{c.address || "Address not set"}</Muted>
                </View>
              </View>
              <InfoLine label="Depot bays" value={c.parkingBays != null ? String(c.parkingBays) : "Not set"} />
              <InfoLine label="Fare zones" value={zc === null ? "…" : String(zc)} />
              <InfoLine label="Stops" value={sc === null ? "…" : String(sc)} />
              <InfoLine label="GPS" value={`${c.latitude.toFixed(4)}, ${c.longitude.toFixed(4)} (±${c.geofenceRadiusMeters || 100} m)`} />
              {c.contactPhone ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Phone size={14} color={colors.mutedForeground} />
                  <Muted>{c.contactPhone}</Muted>
                </View>
              ) : null}
              <View style={{ gap: 4 }}>
                <Muted>Administrator</Muted>
                {campusAdmins === null ? (
                  <Muted>Loading…</Muted>
                ) : campusAdmins.length === 0 ? (
                  <Badge tone="amber">No administrator</Badge>
                ) : (
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{campusAdmins.map((a) => a.fullName).join(", ")}</Text>
                )}
              </View>
              {admins ? (
                <Button variant="secondary" label={campusAdmins?.length ? "Change administrator" : "Assign administrator"} icon={<UserCog size={16} color={colors.foreground} />} onPress={() => setAssigning(c)} />
              ) : null}
            </Card>
          );
        })
      )}

      {form ? (
        <CampusSheet
          form={form}
          setForm={setForm}
          onDone={(t) => {
            setForm(null);
            notice.show("success", t);
          }}
        />
      ) : null}
      {assigning && admins ? (
        <AssignAdminSheet
          campus={assigning}
          admins={admins}
          campuses={campuses}
          onClose={() => setAssigning(null)}
          onDone={(t) => {
            setAssigning(null);
            notice.show("success", t);
          }}
        />
      ) : null}
    </>
  );
}

function CampusSheet({ form, setForm, onDone }: { form: FormState; setForm: (f: FormState | null) => void; onDone: (t: string) => void }) {
  const save = useSaveCampus();
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<FormState>) => setForm({ ...form, ...patch });
  const pin = form.latitude !== null && form.longitude !== null ? { latitude: form.latitude, longitude: form.longitude } : null;

  const submit = () => {
    setError(null);
    if (!form.name.trim() || !form.code.trim()) return setError("Campus name and code are required.");
    if (!pin) return setError("Drop the campus pin on the map, or enter latitude and longitude.");
    const geofence = Number(form.geofenceRadiusMeters);
    if (!(geofence >= 20)) return setError("The geofence must be at least 20 m.");
    if (form.contactEmail.trim() && !/^\S+@\S+\.\S+$/.test(form.contactEmail.trim())) return setError("Enter a valid contact email.");
    const body: CampusInput & { id?: string } = {
      id: form.id,
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      address: form.address.trim(),
      landmark: form.landmark.trim(),
      latitude: pin.latitude,
      longitude: pin.longitude,
      geofenceRadiusMeters: geofence,
      fleetCapacity: Number(form.fleetCapacity) || 0,
      parkingBays: Number(form.parkingBays) || 0,
      contactPhone: form.contactPhone.trim() === "+91" ? "" : form.contactPhone.trim(),
      contactEmail: form.contactEmail.trim(),
      isActive: form.isActive,
    };
    save.mutate(body, {
      onSuccess: () => onDone(form.id ? `Campus ${body.name} updated.` : `New campus ${body.name} added. Assign its administrator next.`),
      onError: (e) => setError(`Could not save the campus: ${errorText(e)}`),
    });
  };

  return (
    <Sheet
      open
      onClose={() => setForm(null)}
      title={form.id ? `Edit campus (${form.code})` : "Add a campus"}
      subtitle="Branch details, depot bays and map location."
      footer={
        <>
          <Button variant="secondary" label="Cancel" style={{ flex: 1 }} onPress={() => setForm(null)} />
          <Button label={form.id ? "Save changes" : "Add campus"} style={{ flex: 1 }} loading={save.isPending} onPress={submit} />
        </>
      }
    >
      <Field label="Campus name">
        <Input value={form.name} onChangeText={(v) => set({ name: v })} placeholder="Graphic Era University, Dehradun" accessibilityLabel="Campus name" />
      </Field>
      <Field label="Campus code (unique)">
        <Input value={form.code} onChangeText={(v) => set({ code: v.toUpperCase() })} autoCapitalize="characters" autoCorrect={false} placeholder="GEU-DDN" accessibilityLabel="Campus code" />
      </Field>
      <Field label="Main gate / depot landmark">
        <Input value={form.landmark} onChangeText={(v) => set({ landmark: v })} placeholder="Bell Road main gate" accessibilityLabel="Main gate or depot landmark" />
      </Field>
      <Field label="Address">
        <Input value={form.address} onChangeText={(v) => set({ address: v })} placeholder="566/6, Bell Road, Clement Town, Dehradun 248002" accessibilityLabel="Address" />
      </Field>
      <Field label="Campus pin (main gate)">
        <MapPinPicker value={pin} label={form.name || "Campus"} onChange={(p) => set({ latitude: p.latitude, longitude: p.longitude })} />
      </Field>
      <View style={{ flexDirection: "row", gap: SPACING.sm }}>
        <View style={{ flex: 1 }}>
          <Field label="Geofence (m)">
            <Input value={form.geofenceRadiusMeters} onChangeText={(v) => set({ geofenceRadiusMeters: v.replace(/[^0-9]/g, "") })} keyboardType="number-pad" accessibilityLabel="Geofence in metres" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Depot bays">
            <Input value={form.parkingBays} onChangeText={(v) => set({ parkingBays: v.replace(/[^0-9]/g, "") })} keyboardType="number-pad" accessibilityLabel="Depot bays" />
          </Field>
        </View>
      </View>
      <Field label="Max buses parked">
        <Input value={form.fleetCapacity} onChangeText={(v) => set({ fleetCapacity: v.replace(/[^0-9]/g, "") })} keyboardType="number-pad" accessibilityLabel="Max buses parked" />
      </Field>
      <Field label="Transport desk phone">
        <Input value={form.contactPhone} onChangeText={(v) => set({ contactPhone: v })} keyboardType="phone-pad" placeholder="+91 8057999901" accessibilityLabel="Transport desk phone" />
      </Field>
      <Field label="Contact email">
        <Input value={form.contactEmail} onChangeText={(v) => set({ contactEmail: v })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="transport@geu.ac.in" accessibilityLabel="Contact email" />
      </Field>
      <ToggleRow label="Campus is active" value={form.isActive} onChange={(v) => set({ isActive: v })} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Sheet>
  );
}

function AssignAdminSheet({
  campus,
  admins,
  campuses,
  onClose,
  onDone,
}: {
  campus: Campus;
  admins: DirectoryUser[];
  campuses: Campus[];
  onClose: () => void;
  onDone: (t: string) => void;
}) {
  const setCampus = useSetUserCampus();
  const [userId, setUserId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const nameOf = useMemo(() => new Map(campuses.map((c) => [c.id, c.name])), [campuses]);
  const chosen = admins.find((a) => a.id === userId);
  const submit = () => {
    if (!chosen) return setError("Choose an administrator.");
    const from = chosen.campusId ? nameOf.get(chosen.campusId) || chosen.campus || "their current campus" : null;
    RNAlert.alert(`Assign ${chosen.fullName} to ${campus.name}?`, from ? `${chosen.fullName} will move from ${from} to ${campus.name}.` : `${chosen.fullName} will only see and manage ${campus.name}.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Save campus",
        onPress: () =>
          setCampus.mutate(
            { userId: chosen.id, campusId: campus.id },
            { onSuccess: (r) => onDone(`${chosen.fullName} is now on ${r?.campusName || campus.name}.`), onError: (e) => setError(errorText(e, "Could not update the campus.")) }
          ),
      },
    ]);
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Administrator for ${campus.name}`}
      subtitle="Each administrator manages exactly one campus."
      footer={
        <>
          <Button variant="secondary" label="Cancel" style={{ flex: 1 }} onPress={onClose} />
          <Button label="Assign" style={{ flex: 1 }} loading={setCampus.isPending} disabled={!chosen} onPress={submit} />
        </>
      }
    >
      {admins.length === 0 ? (
        <Alert tone="info" title="No administrators yet">
          Make someone an Administrator on Accounts first. You pick their campus there too.
        </Alert>
      ) : (
        <Field label="Administrator">
          <SelectField
            accessibilityLabel="Administrator"
            value={userId}
            onChange={setUserId}
            searchable={admins.length > 8}
            options={admins.map((a) => ({ value: a.id, label: a.fullName, hint: a.campusId ? `Now on ${nameOf.get(a.campusId) || a.campus || "another campus"}` : "No campus yet" }))}
          />
        </Field>
      )}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Sheet>
  );
}
