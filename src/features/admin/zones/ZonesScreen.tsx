/**
 * Fee zones for the administrator's campus (web: /admin/zones, components/admin/AdminZonesView.tsx).
 * Students pay the semester fee of the zone of their boarding stop; on pay per trip one ride costs the zone's
 * per-trip fare (not set = pay per trip not offered in that zone).
 */
import { useMemo, useState } from "react";
import { Alert as RNAlert, Text, View } from "react-native";
import { Building2, Layers, MapPin, Pencil, Plus, Trash2 } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Skeleton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useDeleteZone, useDirectory, useSaveZone, useStops, useZones, type ZoneInput } from "../api";
import type { CampusOption, Stop, Zone } from "../schemas";
import { CheckRow, Muted, SearchInput, SelectField, Sheet, ToggleRow, errorText, formatDay, inr, useNotice } from "../shared/ui";
import { parseTripFareField, tripFareFieldFromPaise, zoneFareText } from "@/lib/zone-fare";

export function ZonesScreen() {
  const { colors } = useTheme();
  const directory = useDirectory();
  const campus = directory.data?.actorCampus ?? null;
  const zones = useZones(Boolean(campus));
  const stops = useStops(Boolean(campus));
  return (
    <Screen onRefresh={() => Promise.all([directory.refetch(), zones.refetch(), stops.refetch()])}>
      <QueryState query={directory} skeleton={<Skeleton lines={4} />}>
        {() =>
          campus ? (
            <QueryState query={zones} skeleton={<Skeleton lines={3} height={140} />}>
              {(z) => <Zones campus={campus} zones={z.zones.filter((x) => x.campusId === campus.id)} stops={(stops.data?.stops ?? []).filter((s) => s.campusId === campus.id)} stopsLoading={stops.isLoading} />}
            </QueryState>
          ) : (
            <Card>
              <EmptyState
                icon={<Layers size={24} color={colors.mutedForeground} />}
                title="No campus assigned"
                description="You have no campus yet. Ask a super admin to assign your campus on Accounts."
              />
            </Card>
          )
        }
      </QueryState>
    </Screen>
  );
}

interface FormState {
  id?: string;
  code: string;
  name: string;
  semesterFee: string;
  /** Rupees as typed; "" = not set. */
  perTripFare: string;
  installmentsAllowed: string;
  corridorDescription: string;
  isActive: boolean;
  assignedStopIds: string[];
}

function Zones({ campus, zones, stops, stopsLoading }: { campus: CampusOption; zones: Zone[]; stops: Stop[]; stopsLoading: boolean }) {
  const { colors } = useTheme();
  const notice = useNotice();
  const del = useDeleteZone();
  const [form, setForm] = useState<FormState | null>(null);

  const openCreate = () => {
    const used = new Set(zones.map((z) => z.code.toUpperCase()));
    const letter =
      Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)).find((ch) => !used.has(`ZONE_${ch}`)) ?? String.fromCharCode(65 + (zones.length % 26));
    setForm({ code: `ZONE_${letter}`, name: "", semesterFee: "", perTripFare: "", installmentsAllowed: "1", corridorDescription: "", isActive: true, assignedStopIds: [] });
  };
  const openEdit = (z: Zone) =>
    setForm({
      id: z.id,
      code: z.code,
      name: z.name,
      semesterFee: String(z.semesterFee || ""),
      perTripFare: tripFareFieldFromPaise(z.perTripFarePaise),
      installmentsAllowed: String(z.installmentsAllowed || 3),
      corridorDescription: z.corridorDescription || "",
      isActive: z.isActive !== false,
      assignedStopIds: stops.filter((s) => s.zoneCode === z.code).map((s) => s.id),
    });

  const confirmDelete = (z: Zone) =>
    RNAlert.alert(`Delete zone ${z.code}?`, `${z.name} for ${campus.name} will be deleted. Stops in this zone will be unassigned.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete zone",
        style: "destructive",
        onPress: () =>
          del.mutate(z.id, {
            onSuccess: () => notice.show("success", `Zone ${z.code} deleted.`),
            onError: (e) => notice.show("danger", `Could not delete the zone: ${errorText(e)}`),
          }),
      },
    ]);

  return (
    <>
      <View style={{ gap: SPACING.xs }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>
          Fare zones for {campus.name} <Text style={{ color: colors.mutedForeground, fontWeight: "400" }}>({zones.length})</Text>
        </Text>
        <Muted>Students pay the semester fee of the zone of their boarding stop.</Muted>
      </View>
      {notice.node}
      <Button label="New zone" icon={<Plus size={18} color={colors.primaryForeground} />} onPress={openCreate} />

      {zones.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Layers size={24} color={colors.mutedForeground} />}
            title={`No zones for ${campus.name}`}
            description="Group stops into a fare zone and set its semester pass price."
          />
        </Card>
      ) : (
        zones.map((zone) => {
          const assigned = stops.filter((s) => s.zoneCode === zone.code);
          const active = zone.isActive !== false;
          return (
            <Card key={zone.id}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACING.sm }}>
                <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <Badge tone="blue">{zone.code}</Badge>
                  <Badge tone={active ? "green" : "neutral"}>{active ? "Active" : "Inactive"}</Badge>
                </View>
                <IconButton label={`Edit zone ${zone.code}`} icon={<Pencil size={16} color={colors.foreground} />} onPress={() => openEdit(zone)} />
                <IconButton label={`Delete zone ${zone.code}`} icon={<Trash2 size={16} color={colors.danger} />} onPress={() => confirmDelete(zone)} />
              </View>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{zone.name}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Building2 size={14} color={colors.mutedForeground} />
                <Muted>{campus.name}</Muted>
              </View>
              <View style={{ padding: SPACING.md, borderRadius: 12, backgroundColor: colors.subtle, gap: 2 }}>
                <Muted>Student pass price</Muted>
                <Text style={[TYPE.stat, { color: colors.foreground }]}>
                  {inr(zone.semesterFee)} <Text style={[TYPE.label, { color: colors.mutedForeground }]}>/ semester</Text>
                </Text>
                <Muted>Up to {zone.installmentsAllowed || 3} installments</Muted>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: SPACING.xs }}>
                  <Muted>Per-trip fare</Muted>
                  {zone.perTripFarePaise != null ? (
                    <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{zoneFareText(zone.perTripFarePaise)}</Text>
                  ) : (
                    <Badge tone="neutral">Not set</Badge>
                  )}
                </View>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <MapPin size={14} color={colors.primary} />
                  <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Stops ({assigned.length})</Text>
                </View>
                <Button variant="ghost" label="Assign stops" onPress={() => openEdit(zone)} />
              </View>
              {assigned.length === 0 ? (
                <Muted>No stops in this zone yet.</Muted>
              ) : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {assigned.map((s) => (
                    <Badge key={s.id}>{s.name}</Badge>
                  ))}
                </View>
              )}
              {zone.corridorDescription ? <Muted>Corridor: {zone.corridorDescription}</Muted> : null}
              {zone.updatedAt ? <Muted>Updated {formatDay(zone.updatedAt)}</Muted> : null}
            </Card>
          );
        })
      )}

      {form ? (
        <ZoneSheet
          form={form}
          setForm={setForm}
          campus={campus}
          stops={stops}
          stopsLoading={stopsLoading}
          onDone={(text) => {
            setForm(null);
            notice.show("success", text);
          }}
        />
      ) : null}
    </>
  );
}

function ZoneSheet({
  form,
  setForm,
  campus,
  stops,
  stopsLoading,
  onDone,
}: {
  form: FormState;
  setForm: (f: FormState | null) => void;
  campus: CampusOption;
  stops: Stop[];
  stopsLoading: boolean;
  onDone: (text: string) => void;
}) {
  const { colors } = useTheme();
  const save = useSaveZone();
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<FormState>) => setForm({ ...form, ...patch });
  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? stops.filter((x) => x.name.toLowerCase().includes(s) || x.code.toLowerCase().includes(s) || (x.landmark ?? "").toLowerCase().includes(s)) : stops;
  }, [stops, q]);

  const toggleStop = (id: string) => {
    const next = form.assignedStopIds.includes(id) ? form.assignedStopIds.filter((x) => x !== id) : [...form.assignedStopIds, id];
    const auto = stops
      .filter((s) => next.includes(s.id))
      .map((s) => s.name)
      .join(", ");
    set({ assignedStopIds: next, corridorDescription: auto || form.corridorDescription });
  };
  const selectAll = (all: boolean) =>
    set({ assignedStopIds: all ? stops.map((s) => s.id) : [], corridorDescription: all ? stops.map((s) => s.name).join(", ") : "" });

  const submit = () => {
    setError(null);
    const fee = Number(form.semesterFee);
    if (!form.code.trim() || !form.name.trim()) return setError("Zone code and name are required.");
    if (!(fee > 0)) return setError("Enter the semester fee for this zone.");
    const tripFare = parseTripFareField(form.perTripFare);
    if (!tripFare.ok) return setError(tripFare.error);
    const body: ZoneInput & { id?: string } = {
      id: form.id,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      semesterFee: fee,
      perTripFareRupees: tripFare.rupees,
      installmentsAllowed: Number(form.installmentsAllowed) || 3,
      corridorDescription: form.corridorDescription.trim(),
      isActive: form.isActive,
      campusId: campus.id,
      assignedStopIds: form.assignedStopIds,
    };
    save.mutate(body, {
      onSuccess: () =>
        onDone(
          form.id
            ? `Zone ${body.code} updated and assigned ${body.assignedStopIds.length} stops.`
            : `Zone ${body.code} created for ${campus.name} with fee ${inr(fee)}.`
        ),
      onError: (e) => setError(`Could not save the zone: ${errorText(e)}`),
    });
  };

  return (
    <Sheet
      open
      onClose={() => setForm(null)}
      title={form.id ? `Edit zone (${form.code})` : "Add a fare zone"}
      subtitle={`For ${campus.name} only.`}
      footer={
        <>
          <Button variant="secondary" label="Cancel" style={{ flex: 1 }} onPress={() => setForm(null)} />
          <Button label={form.id ? "Save zone" : "Create zone"} style={{ flex: 1 }} loading={save.isPending} onPress={submit} />
        </>
      }
    >
      <Field label="Zone code">
        <Input value={form.code} onChangeText={(v) => set({ code: v.toUpperCase() })} autoCapitalize="characters" autoCorrect={false} placeholder="ZONE_A" accessibilityLabel="Zone code" />
      </Field>
      <Field label="Semester pass price (₹)">
        <Input value={form.semesterFee} onChangeText={(v) => set({ semesterFee: v.replace(/[^0-9]/g, "") })} keyboardType="number-pad" placeholder="12000" accessibilityLabel="Semester pass price in rupees" />
      </Field>
      <Field label="Per-trip fare (₹)" hint="One ride, one direction, from any stop in this zone. Leave empty: pay per trip is not offered in this zone.">
        <Input value={form.perTripFare} onChangeText={(v) => set({ perTripFare: v.replace(/[^0-9.]/g, "") })} keyboardType="decimal-pad" placeholder="Not set" accessibilityLabel="Per-trip fare in rupees" />
      </Field>
      <Field label="Zone name">
        <Input value={form.name} onChangeText={(v) => set({ name: v })} placeholder="Zone A: Clock Tower and Rajpur Road" accessibilityLabel="Zone name" />
      </Field>
      <Field label="Installments allowed">
        <SelectField
          accessibilityLabel="Installments allowed"
          value={form.installmentsAllowed}
          onChange={(v) => set({ installmentsAllowed: v })}
          options={[
            { value: "1", label: "1 (full payment upfront)" },
            { value: "2", label: "2 (50% split)" },
            { value: "3", label: "3 (standard split)" },
            { value: "4", label: "4 (flexible monthly)" },
          ]}
        />
      </Field>

      <View style={{ gap: SPACING.sm }}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Stops in this zone ({form.assignedStopIds.length} selected)</Text>
        <Muted>Pick stops registered for {campus.name}.</Muted>
        <View style={{ flexDirection: "row", gap: SPACING.sm }}>
          <Button variant="secondary" label="Select all" style={{ flex: 1 }} onPress={() => selectAll(true)} />
          <Button variant="secondary" label="Clear" style={{ flex: 1 }} onPress={() => selectAll(false)} />
        </View>
        <SearchInput value={q} onChangeText={setQ} placeholder={`Search ${stops.length} stops`} />
        {stopsLoading ? (
          <Skeleton lines={3} height={52} />
        ) : stops.length === 0 ? (
          <Alert tone="info" title="No stops for this campus">
            The transport admin creates stops in the route builder first.
          </Alert>
        ) : (
          visible.map((s) => {
            const checked = form.assignedStopIds.includes(s.id);
            const other = s.zoneCode && s.zoneCode !== form.code;
            return (
              <CheckRow
                key={s.id}
                checked={checked}
                onPress={() => toggleStop(s.id)}
                title={`${s.name}${s.code ? ` (${s.code})` : ""}`}
                subtitle={s.landmark || undefined}
                right={checked ? <Badge tone="blue">Selected</Badge> : other ? <Badge>In {s.zoneCode}</Badge> : <Muted>Unassigned</Muted>}
              />
            );
          })
        )}
      </View>

      <Field label="Corridor description">
        <Input
          value={form.corridorDescription}
          onChangeText={(v) => set({ corridorDescription: v })}
          multiline
          style={{ minHeight: 72, textAlignVertical: "top" }}
          placeholder="Clock Tower, Dilaram Chowk, Jakhan, Rajpur Road"
          accessibilityLabel="Corridor description"
        />
      </Field>
      <ToggleRow label="Zone is active" description="Active zones can be used for student passes." value={form.isActive} onChange={(v) => set({ isActive: v })} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Sheet>
  );
}
