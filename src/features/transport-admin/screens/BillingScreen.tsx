/**
 * Fees and payments (web /transport-admin/billing, StaffBillingView): Razorpay ledger and payments that need a
 * check ("Check with Razorpay"), zone fees per campus (create, edit with stops, delete; semester fee and per-trip
 * fare), fares and plans per campus (semester pass / pay per trip switches, per-trip fare of each zone), wallet
 * refunds (approve / reject) and the wallet report with CSV.
 */
import { useEffect, useState } from "react";
import { Alert as RNAlert, Share, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, FileText, Pencil, Plus, RefreshCw, Trash2, Wallet } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Skeleton, Stat } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { getText, taKeys, useAction, useClientState } from "../api";
import { Chips, errorText, KeyValue, SearchField, SectionHead, ToggleRow, useFlash, usePaged } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import { formatDate, inr, isDate, istDay, rupeesFromPaise } from "../lib/format";
import type { Campus, Stop, TransitZone } from "../types";
import { faresFormError, parseTripFareField, tripFareFieldFromPaise, zoneFareText } from "@/lib/zone-fare";

type Tab = "LEDGER" | "ZONES" | "FARES" | "WALLET";

interface Submission {
  id: string;
  status: string;
  amount: number | string | null;
  student_name?: string | null;
  full_name?: string | null;
  transaction_id?: string | null;
  receipt_number?: string | null;
  zone_code?: string | null;
  created_at?: string | null;
  auto_detected?: boolean | null;
}

export function useApprovals() {
  return useQuery({ queryKey: taKeys.approvals, queryFn: async () => (await api.get<{ submissions: Submission[] }>("/api/payments/approvals")).submissions || [] });
}

export function BillingScreen() {
  const [tab, setTab] = useState<Tab>("LEDGER");
  const approvals = useApprovals();
  const cs = useClientState();
  const [flash, show] = useFlash();
  const subs = approvals.data || [];
  const approved = subs.filter((s) => s.status === "APPROVED");
  const needs = subs.filter((s) => s.status !== "APPROVED" && s.status !== "REJECTED" && String(s.transaction_id || "").startsWith("pay_"));
  const collected = approved.reduce((n, s) => n + (Number(s.amount) || 0), 0);
  return (
    <Screen onRefresh={() => Promise.all([approvals.refetch(), cs.refetch()])}>
      {flash}
      <Chips<Tab>
        label="Billing sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: "LEDGER", label: "Ledger" },
          { value: "ZONES", label: "Zones and fees", count: cs.data?.transitZones.length },
          { value: "FARES", label: "Fares and plans" },
          { value: "WALLET", label: "Wallet and refunds" },
        ]}
      />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Stat label="Needs attention" value={approvals.data ? needs.length : "…"} tone={needs.length ? "danger" : "default"} />
        <Stat label="Paid" value={approvals.data ? approved.length : "…"} tone="success" />
        <Stat label="Collected" value={approvals.data ? inr(collected) : "…"} />
      </View>
      {tab === "LEDGER" ? <Ledger query={approvals} needs={needs} show={show} /> : null}
      {tab === "ZONES" ? <Zones show={show} /> : null}
      {tab === "FARES" ? <Fares show={show} /> : null}
      {tab === "WALLET" ? <WalletTab show={show} /> : null}
    </Screen>
  );
}

type Show = (m: string, tone?: "success" | "danger" | "info" | "warning") => void;

// ── Ledger ─────────────────────────────────────────────────────────────────

function Ledger({ query, needs, show }: { query: ReturnType<typeof useApprovals>; needs: Submission[]; show: Show }) {
  const { colors } = useTheme();
  const recheck = useAction((id: string) => api.post<{ message?: string }>("/api/payments/approvals", { submissionId: id, action: "REVERIFY_RAZORPAY" }), {
    invalidate: [taKeys.approvals],
    clientState: true,
  });
  return (
    <QueryState query={query} skeleton={<Skeleton lines={3} height={90} />}>
      {(subs) => {
        const rows = subs.filter((s) => s.status === "APPROVED").sort((a, b) => Date.parse(b.created_at || "") - Date.parse(a.created_at || ""));
        return (
          <>
            {needs.length > 0 ? (
              <Card>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <AlertTriangle size={18} color={colors.danger} />
                  <Text style={[TYPE.bodyStrong, { color: colors.danger, flex: 1 }]}>
                    {needs.length} paid {needs.length === 1 ? "payment has" : "payments have"} not activated a pass
                  </Text>
                </View>
                {needs.map((s) => (
                  <View key={s.id} style={{ gap: 6 }}>
                    <Text style={[TYPE.body, { color: colors.foreground }]}>
                      {s.student_name || s.full_name || "Name not set"} · {inr(s.amount)}
                    </Text>
                    <Text style={[TYPE.label, { color: colors.mutedForeground }]} selectable>
                      {s.transaction_id}
                    </Text>
                    <Button
                      variant="secondary"
                      label="Check with Razorpay"
                      icon={<RefreshCw size={16} color={colors.foreground} />}
                      loading={recheck.isPending && recheck.variables === s.id}
                      onPress={() =>
                        recheck.mutate(s.id, {
                          onSuccess: (d) => show(d?.message || "Razorpay confirmed the payment."),
                          onError: (e) => show(errorText(e, "Could not check the payment."), "danger"),
                        })
                      }
                    />
                  </View>
                ))}
              </Card>
            ) : null}
            <SectionHead title="Fee ledger" subtitle="Approved payments, newest first." />
            {rows.length === 0 ? (
              <Card>
                <EmptyState icon={<FileText size={22} color={colors.mutedForeground} />} title="No approved payments yet" description="Payments show here once Razorpay confirms them." />
              </Card>
            ) : (
              <LedgerList rows={rows} />
            )}
          </>
        );
      }}
    </QueryState>
  );
}

function LedgerList({ rows }: { rows: Submission[] }) {
  const { colors } = useTheme();
  const paged = usePaged(rows, 30);
  return (
    <>
      {paged.items.map((p) => (
        <Card key={p.id}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]} numberOfLines={1}>
              {p.student_name || p.full_name || "Name not set"}
            </Text>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{inr(p.amount)}</Text>
          </View>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
            {p.zone_code ? `Zone: ${p.zone_code}` : "Plan not set"} · {formatDate(p.created_at)}
          </Text>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]} selectable>
            {p.receipt_number || "No receipt number"} · {p.transaction_id || "No reference"}
          </Text>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Badge tone="green">Approved</Badge>
            {p.auto_detected ? <Badge tone="blue">Razorpay</Badge> : null}
          </View>
        </Card>
      ))}
      {paged.more}
    </>
  );
}

// ── Zones and fees ─────────────────────────────────────────────────────────

interface ZoneForm {
  id?: string;
  code: string;
  name: string;
  fee: string;
  /** Per-trip fare in rupees as typed; "" = not set. */
  tripFare: string;
  installments: number;
  description: string;
  isActive: boolean;
  stopIds: string[];
}

function useCampusChoice(campuses: Campus[]) {
  const { user } = useAuth();
  const [campusId, setCampusId] = useState("");
  useEffect(() => {
    if (!campusId && campuses.length) setCampusId(campuses.find((c) => c.id === user?.campusId)?.id || campuses[0].id);
  }, [campuses, campusId, user?.campusId]);
  return [campusId, setCampusId] as const;
}

function Zones({ show }: { show: Show }) {
  const { colors } = useTheme();
  const cs = useClientState();
  const campuses = cs.data?.campuses || [];
  const [campusId, setCampusId] = useCampusChoice(campuses);
  const [form, setForm] = useState<ZoneForm | null>(null);
  const [stopQ, setStopQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const zones = (cs.data?.transitZones || []).filter((z) => z.campusId === campusId);
  const stops: Stop[] = (cs.data?.stops || []).filter((s) => s.campusId === campusId);
  const campus = campuses.find((c) => c.id === campusId);
  const save = useAction(
    (f: ZoneForm & { tripFareRupees: number | null }) => {
      const body = {
        code: f.code.trim().toUpperCase(),
        name: f.name.trim(),
        semesterFee: Number(f.fee) || 0,
        perTripFareRupees: f.tripFareRupees,
        installmentsAllowed: f.installments,
        corridorDescription: f.description.trim(),
        isActive: f.isActive,
        campusId,
        assignedStopIds: f.stopIds,
      };
      return f.id ? api.patch(`/api/zones/${encodeURIComponent(f.id)}`, body) : api.post("/api/zones", body);
    },
    { clientState: true, invalidate: [taKeys.fares] }
  );
  const remove = useAction((z: TransitZone) => api.delete(`/api/zones/${encodeURIComponent(z.id || z.code)}`), { clientState: true });
  const toggleStop = (id: string) =>
    setForm((f) => {
      if (!f) return f;
      const stopIds = f.stopIds.includes(id) ? f.stopIds.filter((x) => x !== id) : [...f.stopIds, id];
      const auto = stops.filter((s) => stopIds.includes(s.id)).map((s) => s.name).join(", ");
      return { ...f, stopIds, description: auto || f.description };
    });
  const submit = () => {
    if (!form) return;
    if (!campusId) return setError("Choose a campus first.");
    if (!form.code.trim() || !form.name.trim()) return setError("Zone code and zone name are required.");
    if (!(Number(form.fee) > 0)) return setError("Enter the semester fee for this zone.");
    const tripFare = parseTripFareField(form.tripFare);
    if (!tripFare.ok) return setError(tripFare.error);
    setError(null);
    save.mutate({ ...form, tripFareRupees: tripFare.rupees }, {
      onSuccess: () => {
        show(form.id ? `Zone ${form.code.toUpperCase()} saved with ${form.stopIds.length} stops.` : `Zone ${form.code.toUpperCase()} created${campus ? ` for ${campus.name}` : ""} with a fee of ${inr(form.fee)}.`);
        setForm(null);
      },
      onError: (e) => setError(errorText(e, "Could not save the zone.")),
    });
  };
  const shownStops = stops.filter((s) => !stopQ.trim() || `${s.name} ${s.code}`.toLowerCase().includes(stopQ.trim().toLowerCase()));
  return (
    <QueryState query={cs}>
      {() => (
        <>
          {campuses.length > 1 ? <Chips label="Campus" value={campusId} onChange={setCampusId} options={campuses.map((c) => ({ value: c.id, label: c.name }))} /> : null}
          <Button
            label="Add zone"
            icon={<Plus size={18} color={colors.primaryForeground} />}
            disabled={!campusId}
            onPress={() => {
              setError(null);
              setStopQ("");
              setForm({ code: `ZONE_${String.fromCharCode(65 + (zones.length % 26))}`, name: "", fee: "", tripFare: "", installments: 1, description: "", isActive: true, stopIds: [] });
            }}
          />
          {zones.length === 0 ? (
            <Card>
              <EmptyState icon={<Wallet size={22} color={colors.mutedForeground} />} title="No zones on this campus" description="Add a zone with its semester fee and stops. Students pay the fee of their stop's zone." />
            </Card>
          ) : (
            zones.map((z) => {
              const zs = stops.filter((s) => s.zoneCode === z.code);
              return (
                <Card key={z.id || z.code}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{z.name}</Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{z.code}</Text>
                    </View>
                    <Badge tone={z.isActive !== false ? "green" : "neutral"}>{z.isActive !== false ? "Active" : "Off"}</Badge>
                  </View>
                  <KeyValue
                    rows={[
                      ["Semester fee", inr(z.semesterFee)],
                      ["Per-trip fare", zoneFareText(z.perTripFarePaise)],
                      ["Instalments", String(z.installmentsAllowed || 1)],
                      ["Stops", zs.length ? zs.map((s) => s.name).join(", ") : "None"],
                    ]}
                  />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Button
                      style={{ flex: 1 }}
                      variant="secondary"
                      label="Edit"
                      icon={<Pencil size={16} color={colors.foreground} />}
                      onPress={() => {
                        setError(null);
                        setStopQ("");
                        setForm({
                          id: z.id || z.code,
                          code: z.code,
                          name: z.name,
                          fee: String(z.semesterFee || ""),
                          tripFare: tripFareFieldFromPaise(z.perTripFarePaise),
                          installments: z.installmentsAllowed || 1,
                          description: z.corridorDescription || "",
                          isActive: z.isActive !== false,
                          stopIds: zs.map((s) => s.id),
                        });
                      }}
                    />
                    <IconButton
                      label={`Delete zone ${z.code}`}
                      icon={<Trash2 size={18} color={colors.danger} />}
                      onPress={() =>
                        RNAlert.alert(`Delete ${z.name} (${z.code})?`, `Stops in this zone${campus ? ` at ${campus.name}` : ""} lose their zone. Passes already issued stay valid.`, [
                          { text: "Cancel", style: "cancel" },
                          {
                            text: "Delete zone",
                            style: "destructive",
                            onPress: () => remove.mutate(z, { onSuccess: () => show(`Zone ${z.code} deleted.`), onError: (e) => show(errorText(e, "Could not delete the zone."), "danger") }),
                          },
                        ])
                      }
                    />
                  </View>
                </Card>
              );
            })
          )}
          <FormSheet open={form != null} title={form?.id ? "Edit zone" : "Add zone"} onClose={() => setForm(null)} primaryLabel={form?.id ? "Save zone" : "Create zone"} onPrimary={submit} primaryLoading={save.isPending}>
            {form ? (
              <>
                {error ? <Alert tone="danger">{error}</Alert> : null}
                <Field label="Zone code" hint="Printed on passes.">
                  <Input value={form.code} onChangeText={(code) => setForm({ ...form, code })} autoCapitalize="characters" />
                </Field>
                <Field label="Semester fee (₹)" hint="What each student in this zone pays.">
                  <Input value={form.fee} onChangeText={(fee) => setForm({ ...form, fee: fee.replace(/[^0-9.]/g, "") })} keyboardType="decimal-pad" />
                </Field>
                <Field label="Per-trip fare (₹)" hint="One ride, one direction, from any stop in this zone. Leave empty: pay per trip is not offered in this zone.">
                  <Input value={form.tripFare} onChangeText={(tripFare) => setForm({ ...form, tripFare: tripFare.replace(/[^0-9.]/g, "") })} keyboardType="decimal-pad" placeholder="Not set" />
                </Field>
                <Field label="Zone name">
                  <Input value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder="Near zone" />
                </Field>
                <Field label="Instalments allowed">
                  <Chips label="Instalments allowed" value={String(form.installments)} onChange={(v) => setForm({ ...form, installments: Number(v) })} options={[
                    { value: "1", label: "1 (full)" },
                    { value: "2", label: "2 (50% each)" },
                    { value: "3", label: "3" },
                    { value: "4", label: "4" },
                  ]} />
                </Field>
                <ToggleRow label="Zone is active" value={form.isActive} onChange={(isActive) => setForm({ ...form, isActive })} />
                <SectionHead title={`Stops in this zone (${form.stopIds.length} selected)`} />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button style={{ flex: 1 }} variant="secondary" label="Select all" onPress={() => setForm({ ...form, stopIds: stops.map((s) => s.id), description: stops.map((s) => s.name).join(", ") })} />
                  <Button style={{ flex: 1 }} variant="secondary" label="Clear" onPress={() => setForm({ ...form, stopIds: [], description: "" })} />
                </View>
                <SearchField value={stopQ} onChange={setStopQ} placeholder="Search stops" />
                {shownStops.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No stops on this campus match.</Text> : null}
                {shownStops.map((s) => {
                  const on = form.stopIds.includes(s.id);
                  return (
                    <Button
                      key={s.id}
                      variant={on ? "primary" : "secondary"}
                      label={`${s.name}${s.zoneCode && s.zoneCode !== form.code ? ` (now ${s.zoneCode})` : ""}`}
                      icon={on ? <Check size={16} color={colors.primaryForeground} /> : undefined}
                      accessibilityState={{ selected: on }}
                      onPress={() => toggleStop(s.id)}
                    />
                  );
                })}
                <Field label="Corridor description" hint="Filled from the selected stops; you can edit it.">
                  <Input value={form.description} onChangeText={(description) => setForm({ ...form, description })} multiline style={{ minHeight: 80, textAlignVertical: "top" }} />
                </Field>
              </>
            ) : null}
          </FormSheet>
        </>
      )}
    </QueryState>
  );
}

// ── Fares and plans ────────────────────────────────────────────────────────
// Web: components/transport-admin/billing/BillingFares.tsx. Two switches per campus (PUT /api/transport-admin/fares)
// and the per-trip fare of each zone (PATCH /api/zones/[id]). One ride costs the fare of the student's zone.
interface FareRow {
  campusId: string;
  subscriptionEnabled: boolean;
  perTripEnabled: boolean;
  saved: boolean;
}
interface FareZone {
  id: string;
  code: string | null;
  name: string | null;
  isActive: boolean;
  perTripFarePaise: number | null;
}
interface FaresData {
  ready: boolean;
  campuses: { id: string; name: string }[];
  settings: Record<string, FareRow>;
  /** Missing on servers before Jan 2027. */
  zones?: Record<string, FareZone[]>;
}
function Fares({ show }: { show: Show }) {
  const { colors } = useTheme();
  const q = useQuery({ queryKey: taKeys.fares, queryFn: () => api.get<FaresData>("/api/transport-admin/fares") });
  const [campusId, setCampusId] = useState("");
  const [f, setF] = useState<{ sub: boolean; trip: boolean } | null>(null);
  const load = (d: FaresData, id: string) => {
    const r = d.settings[id];
    if (r) setF({ sub: r.subscriptionEnabled, trip: r.perTripEnabled });
  };
  // Fill the form when the fares load or are saved (the save returns fresh data), not on every focus refetch.
  const stamp = q.data ? JSON.stringify(q.data.settings) : "";
  useEffect(() => {
    if (!q.data) return;
    const id = campusId && q.data.settings[campusId] ? campusId : q.data.campuses[0]?.id || "";
    setCampusId(id);
    if (id) load(q.data, id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp]);
  const zones = q.data?.zones?.[campusId] ?? [];
  const formError = f ? faresFormError(f, zones) : null;
  const save = useAction(() => api.put<FaresData>("/api/transport-admin/fares", { campusId, subscriptionEnabled: f!.sub, perTripEnabled: f!.trip }), { invalidate: [taKeys.fares] });
  const doSave = () => {
    const before = q.data?.settings[campusId];
    const go = () => save.mutate(undefined, { onSuccess: () => show("Fares saved."), onError: (e) => show(errorText(e, "Could not save the fares."), "danger") });
    if (before?.subscriptionEnabled && f && !f.sub) {
      RNAlert.alert("Turn off the semester pass?", "New students can no longer buy a semester pass on this campus. Passes already bought stay valid until they end.", [
        { text: "Keep it on", style: "cancel" },
        { text: "Turn it off", style: "destructive", onPress: go },
      ]);
    } else go();
  };
  return (
    <QueryState query={q} skeleton={<Skeleton lines={2} height={160} />}>
      {(d) => {
        if (d.campuses.length === 0) return <Card><EmptyState icon={<Wallet size={22} color={colors.mutedForeground} />} title="You have no campus yet" description="Ask your administrator to assign your campus on Accounts and roles." /></Card>;
        if (!d.ready) return <Alert tone="warning" title="Database update needed">Fares need the fares and wallet database update. Ask a super admin to run it.</Alert>;
        if (!f) return <Skeleton />;
        const missing = zones.filter((z) => z.isActive && z.perTripFarePaise == null).length;
        return (
          <>
            {d.campuses.length > 1 ? <Chips label="Campus" value={campusId} onChange={(id) => (setCampusId(id), load(d, id))} options={d.campuses.map((c) => ({ value: c.id, label: c.name }))} /> : null}
            <Card>
              <SectionHead title="How students pay" subtitle={d.settings[campusId]?.saved ? undefined : "Not saved yet: this campus uses the semester pass only."} />
              <ToggleRow label="Semester pass" description="One fee per semester from the zone of the student's stop (Zones and fees)." value={f.sub} onChange={(sub) => setF({ ...f, sub })} />
              <ToggleRow
                label="Pay per trip"
                description="Students pay each ride from their wallet."
                info={{ text: "One ride costs the per-trip fare of the zone of the student's stop." }}
                value={f.trip}
                onChange={(trip) => setF({ ...f, trip })}
              />
              {formError ? <Alert tone="warning">{formError}</Alert> : null}
              <Button label="Save fares" loading={save.isPending} disabled={Boolean(formError)} onPress={doSave} />
            </Card>
            <Card>
              <SectionHead title="Per-trip fare by zone" subtitle="One ride, one direction." info={{ text: "Every stop in a zone costs the same, whichever bus the student rides." }} />
              {missing > 0 ? <Alert tone="warning">{`${missing} active ${missing === 1 ? "zone has" : "zones have"} no per-trip fare. Students in ${missing === 1 ? "that zone" : "those zones"} cannot pay per trip.`}</Alert> : null}
              {zones.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No zones on this campus. Add zones in the Zones and fees tab first.</Text> : null}
              {zones.map((z) => (
                <ZoneFareRow key={z.id} zone={z} show={show} />
              ))}
            </Card>
          </>
        );
      }}
    </QueryState>
  );
}
function ZoneFareRow({ zone, show }: { zone: FareZone; show: Show }) {
  const { colors } = useTheme();
  const [value, setValue] = useState<string | null>(null); // null = not editing
  const [error, setError] = useState<string | null>(null);
  const label = zone.name || zone.code || "Zone";
  const save = useAction((rupees: number | null) => api.patch(`/api/zones/${encodeURIComponent(zone.id)}`, { perTripFareRupees: rupees }), {
    clientState: true,
    invalidate: [taKeys.fares],
  });
  const submit = () => {
    const parsed = parseTripFareField(value ?? "");
    if (!parsed.ok) return setError(parsed.error);
    setError(null);
    save.mutate(parsed.rupees, {
      onSuccess: () => {
        setValue(null);
        show(parsed.rupees == null ? `Per-trip fare for ${label} cleared.` : `Per-trip fare for ${label} saved.`);
      },
      onError: (e) => setError(errorText(e, "Could not save the fare.")),
    });
  };
  return (
    <View style={{ gap: 6, paddingVertical: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{label}</Text>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {zone.code ? <Badge tone="blue">{zone.code}</Badge> : null}
            {!zone.isActive ? <Badge>Inactive</Badge> : null}
          </View>
        </View>
        {value == null ? (
          <>
            {zone.perTripFarePaise != null ? <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{zoneFareText(zone.perTripFarePaise)}</Text> : <Badge tone="amber">Not set</Badge>}
            <IconButton label={`Edit the per-trip fare for ${label}`} icon={<Pencil size={16} color={colors.foreground} />} onPress={() => (setError(null), setValue(tripFareFieldFromPaise(zone.perTripFarePaise)))} />
          </>
        ) : null}
      </View>
      {value != null ? (
        <>
          <Field label={`Per-trip fare for ${label} (₹)`} hint="Leave empty to clear: students in this zone then cannot pay per trip.">
            <Input value={value} onChangeText={(v) => setValue(v.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" placeholder="Not set" autoFocus />
          </Field>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button style={{ flex: 1 }} label="Save" loading={save.isPending} onPress={submit} />
            <Button style={{ flex: 1 }} variant="secondary" label="Cancel" disabled={save.isPending} onPress={() => setValue(null)} />
          </View>
        </>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </View>
  );
}
// ── Wallet and refunds ─────────────────────────────────────────────────────

interface RefundRow {
  id: string;
  amountPaise: number;
  status: "PENDING" | "PAID" | "REJECTED" | "FAILED";
  reason: string | null;
  decisionNote: string | null;
  createdAt: string;
  decidedAt: string | null;
  studentName: string | null;
  studentCode: string | null;
}
const REFUND_STATUS: Record<RefundRow["status"], { tone: "amber" | "green" | "red"; label: string }> = {
  PENDING: { tone: "amber", label: "Waiting" },
  PAID: { tone: "green", label: "Refunded" },
  REJECTED: { tone: "red", label: "Not approved" },
  FAILED: { tone: "red", label: "Partly refunded" },
};

function WalletTab({ show }: { show: Show }) {
  const { colors } = useTheme();
  const queue = useQuery({ queryKey: taKeys.walletRefunds, queryFn: () => api.get<{ rows: RefundRow[]; ready: boolean }>("/api/transport-admin/wallet-refunds") });
  const [from, setFrom] = useState(istDay(-29));
  const [to, setTo] = useState(istDay());
  const validRange = isDate(from) && isDate(to) && from <= to;
  const report = useQuery({
    queryKey: taKeys.walletReport(from, to),
    enabled: validRange,
    queryFn: async () =>
      (
        await api.get<{ report: { addedPaise: number; ridePaymentsPaise: number; chargedPaise: number; refundedPaise: number; rides: number; noShows: number; students: number; truncated: boolean } }>(
          "/api/transport-admin/wallet-report",
          { query: { from, to } }
        )
      ).report,
  });
  const [rejecting, setRejecting] = useState<RefundRow | null>(null);
  const [note, setNote] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const decide = useAction((b: { action: "APPROVE" | "REJECT"; id: string; note?: string }) => api.post<any>("/api/transport-admin/wallet-refunds", b), {
    invalidate: [taKeys.walletRefunds, ["ta", "wallet-report"]],
  });
  const approve = (r: RefundRow) =>
    RNAlert.alert(`Refund ${rupeesFromPaise(r.amountPaise)} to ${r.studentName || "this student"}?`, "Razorpay sends the money back to the student's own payments, newest first. This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Approve refund",
        style: "destructive",
        onPress: () =>
          decide.mutate(
            { action: "APPROVE", id: r.id },
            {
              onSuccess: (d) =>
                d?.complete
                  ? show(`${rupeesFromPaise(d.refundedPaise)} refunded.`)
                  : show(`Only ${rupeesFromPaise(d?.refundedPaise || 0)} was refunded: ${d?.error || "Razorpay refused the rest"}. The rest is back in the wallet.`, "warning"),
              onError: (e) => show(errorText(e, "Could not approve the refund."), "danger"),
            }
          ),
      },
    ]);
  const shareCsv = async () => {
    setSharing(true);
    try {
      const csv = await getText(`/api/transport-admin/wallet-report?from=${from}&to=${to}&format=csv`);
      await Share.share({ title: `Wallet report ${from} to ${to}`, message: csv });
    } catch (e) {
      show(errorText(e, "Could not download the report."), "danger");
    } finally {
      setSharing(false);
    }
  };
  return (
    <>
      <QueryState query={queue} skeleton={<Skeleton lines={2} height={80} />}>
        {(d) => {
          const pending = d.rows.filter((r) => r.status === "PENDING");
          const decided = d.rows.filter((r) => r.status !== "PENDING");
          return (
            <>
              {!d.ready ? <Alert tone="warning" title="Database update needed">Apply the fares and wallet migration to use wallets and refunds.</Alert> : null}
              <Card>
                <SectionHead title={`Refund requests (${pending.length} waiting)`} subtitle="Approved money goes back to the student's Razorpay payments." />
                {pending.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No refund requests waiting. Students ask from their wallet page.</Text> : null}
                {pending.map((r) => (
                  <View key={r.id} style={{ gap: 6, paddingVertical: 6 }}>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>
                        {r.studentName || "Name not set"}
                        {r.studentCode ? ` · ${r.studentCode}` : ""}
                      </Text>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{rupeesFromPaise(r.amountPaise)}</Text>
                    </View>
                    <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                      Asked {formatDate(r.createdAt)}
                      {r.reason ? ` · “${r.reason}”` : ""}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <Button style={{ flex: 1 }} label="Approve" disabled={decide.isPending} onPress={() => approve(r)} />
                      <Button style={{ flex: 1 }} variant="secondary" label="Reject" disabled={decide.isPending} onPress={() => (setNote(""), setRejectError(null), setRejecting(r))} />
                    </View>
                  </View>
                ))}
                {decided.length > 0 ? (
                  <>
                    <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Recently decided ({decided.length})</Text>
                    {decided.map((r) => (
                      <View key={r.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={[TYPE.body, { color: colors.foreground }]} numberOfLines={1}>
                            {r.studentName || "Name not set"}
                          </Text>
                          <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={2}>
                            {r.decidedAt ? formatDate(r.decidedAt) : ""}
                            {r.decisionNote ? ` · ${r.decisionNote}` : ""}
                          </Text>
                        </View>
                        <Text style={[TYPE.body, { color: colors.foreground }]}>{rupeesFromPaise(r.amountPaise)}</Text>
                        <Badge tone={REFUND_STATUS[r.status].tone}>{REFUND_STATUS[r.status].label}</Badge>
                      </View>
                    ))}
                  </>
                ) : null}
              </Card>
            </>
          );
        }}
      </QueryState>
      <Card>
        <SectionHead title="Wallet report" subtitle="Students on your campuses, by day (IST)." />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field label="From" hint="YYYY-MM-DD">
              <Input value={from} onChangeText={setFrom} keyboardType="numbers-and-punctuation" maxLength={10} />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="To" hint="YYYY-MM-DD">
              <Input value={to} onChangeText={setTo} keyboardType="numbers-and-punctuation" maxLength={10} />
            </Field>
          </View>
        </View>
        {!validRange ? <Alert tone="warning">Enter two dates, the first on or before the second.</Alert> : null}
        {validRange ? (
          <QueryState query={report} skeleton={<Skeleton lines={1} height={80} />}>
            {(r) => (
              <>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Stat label="Money added" value={rupeesFromPaise(r.addedPaise)} />
                  <Stat label="Paid for rides" value={rupeesFromPaise(r.ridePaymentsPaise)} />
                </View>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Stat label="Rides charged" value={rupeesFromPaise(r.chargedPaise)} />
                  <Stat label="Refunded" value={rupeesFromPaise(r.refundedPaise)} />
                </View>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                  {r.rides} rides · {r.noShows} no-shows · {r.students} students.{r.truncated ? " Only the first 5,000 rows are counted; choose fewer days." : ""}
                </Text>
              </>
            )}
          </QueryState>
        ) : null}
        <Button variant="secondary" label="Share CSV" loading={sharing} disabled={!validRange} onPress={shareCsv} />
      </Card>
      <FormSheet
        open={rejecting != null}
        title="Reject refund request"
        onClose={() => setRejecting(null)}
        primaryLabel="Reject"
        primaryVariant="danger"
        primaryLoading={decide.isPending}
        onPrimary={() => {
          if (!rejecting) return;
          if (note.trim().length < 3) return setRejectError("Give a reason the student will see.");
          decide.mutate(
            { action: "REJECT", id: rejecting.id, note: note.trim() },
            {
              onSuccess: () => {
                setRejecting(null);
                show("Request not approved. The money is back in the student's wallet.");
              },
              onError: (e) => setRejectError(errorText(e, "Could not save the decision.")),
            }
          );
        }}
      >
        {rejectError ? <Alert tone="danger">{rejectError}</Alert> : null}
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
          {rejecting ? `${rupeesFromPaise(rejecting.amountPaise)} goes back into ${rejecting.studentName || "the student"}'s wallet.` : ""}
        </Text>
        <Field label="Reason the student will see">
          <Input value={note} onChangeText={setNote} maxLength={300} multiline placeholder="For example: rides this month are still being settled" style={{ minHeight: 90, textAlignVertical: "top" }} />
        </Field>
      </FormSheet>
    </>
  );
}
