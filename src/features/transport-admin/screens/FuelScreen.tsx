/**
 * Fuel (web /transport-admin/fuel, FuelView): Overview (month cost, forecast, km/L, low km/L days, each bus's
 * level and the cost split), Refuels (fuel bills from the pump, `features/fuel/RefuelsList`, read only), Events
 * (sensor refuels and drops: bill amount, receipt photo, note, reviewed) and Prices. Loads when opened and on pull to refresh only (no polling). A fuel-drop push opens
 * /transport-admin/fuel?tab=events&event=<id>, which opens that event here.
 * APIs: GET /api/transport-admin/fuel/summary|events|prices, PATCH events/:id, POST events/:id/receipt, POST prices.
 * Bus fuel settings (fuel type, tank, expected km/L) are edited on the website.
 */
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Image, Linking, Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Camera, ChevronLeft, ChevronRight, Fuel } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Segmented, Stat } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { loadStoredSession } from "@/lib/auth";
import { API_BASE_URL } from "@/lib/config";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { fuelBillKeys } from "@/features/fuel/api";
import { RefuelsList } from "@/features/fuel/RefuelsList";
import { useFuelEvents, useFuelPrices, useFuelReceipt, useFuelSummary, useSetFuelPrice, useUpdateFuelEvent } from "../api";
import { CameraCapture, type CapturedPhoto } from "../components/CameraCapture";
import { Chips, errorText, KeyValue, OptionPicker, SectionHead, ToggleRow, useFlash } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import { formatDateTime, isDate, istDay } from "../lib/format";
import {
  currentPrices,
  eventLine,
  FUEL_TYPE_LABELS,
  FUEL_TYPES,
  fuelTypeLabel,
  istMonth,
  kmplText,
  kmText,
  litresText,
  monthLabel,
  NO_SENSOR_TEXT,
  parseRupees,
  PRICE_NOT_SET_TEXT,
  rupees,
  shiftMonth,
} from "../lib/fuel";
import type { FuelEvent, FuelSummary } from "../schemas";

type Tab = "overview" | "refuels" | "events" | "prices";
const TABS: { value: Tab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "refuels", label: "Refuels" },
  { value: "events", label: "Events" },
  { value: "prices", label: "Prices" },
];

export function FuelScreen() {
  const params = useLocalSearchParams<{ tab?: string; event?: string }>();
  const focusEvent = typeof params.event === "string" ? params.event : null;
  const [tab, setTab] = useState<Tab>(focusEvent ? "events" : TABS.find((t) => t.value === params.tab)?.value ?? "overview");
  // A new push while the screen is open: show its event (state adjusted during render, not in an effect).
  const [seenFocus, setSeenFocus] = useState(focusEvent);
  if (focusEvent !== seenFocus) {
    setSeenFocus(focusEvent);
    if (focusEvent) setTab("events");
  }
  return (
    <>
      {tab === "overview" ? <OverviewTab tab={tab} setTab={setTab} /> : null}
      {tab === "refuels" ? <RefuelsTab tab={tab} setTab={setTab} /> : null}
      {tab === "events" ? <EventsTab tab={tab} setTab={setTab} focusEvent={focusEvent} /> : null}
      {tab === "prices" ? <PricesTab tab={tab} setTab={setTab} /> : null}
    </>
  );
}

function Tabs({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  return <Segmented options={TABS} value={tab} onChange={setTab} />;
}

function OverviewTab({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const { colors } = useTheme();
  const [month, setMonth] = useState(istMonth());
  const q = useFuelSummary(month);
  const thisMonth = istMonth();
  return (
    <Screen onRefresh={() => q.refetch()}>
      <Tabs tab={tab} setTab={setTab} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <IconButton label="Previous month" icon={<ChevronLeft size={20} color={colors.foreground} />} onPress={() => setMonth((m) => shiftMonth(m, -1))} />
        <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1, textAlign: "center" }]} accessibilityRole="header">
          {monthLabel(month)}
        </Text>
        <IconButton label="Next month" disabled={month >= thisMonth} icon={<ChevronRight size={20} color={month >= thisMonth ? colors.mutedForeground : colors.foreground} />} onPress={() => setMonth((m) => (m >= thisMonth ? m : shiftMonth(m, 1)))} />
      </View>
      <QueryState query={q}>{(s) => <Overview s={s} onEvents={() => setTab("events")} />}</QueryState>
    </Screen>
  );
}

function Overview({ s, onEvents }: { s: FuelSummary; onEvents: () => void }) {
  const { colors } = useTheme();
  const o = s.overview;
  const noData = o.km == null && o.litres == null;
  return (
    <>
      {o.unreviewedEvents > 0 ? (
        <Alert tone="warning" title={`${o.unreviewedEvents} fuel event${o.unreviewedEvents === 1 ? "" : "s"} to review`}>
          Enter the bill for refuels and mark each one reviewed.
        </Alert>
      ) : null}
      {o.unreviewedEvents > 0 ? <Button variant="secondary" label="Open events" onPress={onEvents} /> : null}
      {s.buses.length === 0 ? (
        <Card>
          <EmptyState icon={<Fuel size={22} color={colors.mutedForeground} />} title="No buses on your campus" description="Add buses in Bus fleet first." />
        </Card>
      ) : noData ? (
        <Card>
          <EmptyState
            icon={<Fuel size={22} color={colors.mutedForeground} />}
            title="No fuel data for this month yet"
            description="Totals appear the morning after a bus with a recorder runs. Buses without a fuel sensor show only their km."
          />
        </Card>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Stat label="Fuel cost" value={rupees(o.costPaise) ?? (o.litres != null ? PRICE_NOT_SET_TEXT : "No data yet")} />
        <Stat label="Month forecast" value={rupees(o.forecastPaise) ?? (o.forecastNote || "No forecast")} />
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Stat label="Average km/L" value={kmplText(o.avgKmpl)} />
        <Stat label="Low km/L days" value={o.anomalyCount} tone={o.anomalyCount ? "danger" : "default"} />
      </View>
      <Card>
        <SectionHead title="This month" />
        <KeyValue
          rows={[
            ["Distance", `${kmText(o.km)}${o.kmEstimated ? " (some estimated)" : ""}`],
            ["Fuel used", litresText(o.litres)],
            ["Refuels paid", rupees(o.refuelSpendPaise) ?? (o.refuelsWithoutPrice ? PRICE_NOT_SET_TEXT : "No refuels")],
            ...(o.forecastPaise != null && o.forecastNote ? ([["Forecast", o.forecastNote]] as [string, string][]) : []),
            ...(o.costPerRidePaise != null ? ([["Fuel cost per student ride", `${rupees(o.costPerRidePaise)} (${(o.rides ?? 0).toLocaleString("en-IN")} rides)`]] as [string, string][]) : []),
          ]}
        />
      </Card>
      {s.buses.length ? <SectionHead title="Buses" /> : null}
      {s.buses.map((b) => (
        <Card key={b.id}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Bus {b.busNumber}</Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{`${b.registrationNo} · ${fuelTypeLabel(b.fuelType)}`}</Text>
            </View>
            {b.anomalyDays > 0 ? <Badge tone="red">{`${b.anomalyDays} low km/L`}</Badge> : null}
            {b.sensor ? <Badge tone="green">Fuel sensor</Badge> : <Badge>{NO_SENSOR_TEXT}</Badge>}
          </View>
          <KeyValue
            rows={[
              ["Last level", b.level ? `${b.level.fuelL.toFixed(1)} L · ${formatDateTime(b.level.at)}` : NO_SENSOR_TEXT],
              ["km/L this month", kmplText(b.kmpl)],
              ["Cost this month", rupees(b.costPaise) ?? (b.litres != null ? PRICE_NOT_SET_TEXT : "No data yet")],
              ["Distance", `${kmText(b.km)}${b.kmEstimated ? " (estimated)" : ""}`],
            ]}
          />
          {b.lastAnomaly ? <Text style={[TYPE.label, { color: colors.danger }]}>{b.lastAnomaly}</Text> : null}
        </Card>
      ))}
      {s.byRoute.length ? (
        <Card>
          <SectionHead title="Cost per route" subtitle="Each bus-day's cost shared over that day's runs by km" />
          <KeyValue rows={s.byRoute.map((r) => [r.name, rupees(r.costPaise) ?? "—"] as [string, string])} />
        </Card>
      ) : null}
      {s.byZone.length ? (
        <Card>
          <SectionHead title="Cost per zone" subtitle="Each route's cost shared over its stops in each fee zone" />
          <KeyValue rows={s.byZone.map((z) => [z.name, rupees(z.costPaise) ?? "—"] as [string, string])} />
        </Card>
      ) : null}
    </>
  );
}

/** Fuel bills captured at the pump (platform docs/FUEL_BILLS.md "Refuels"), read only here. */
function RefuelsTab({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const to = usePortalHref();
  const qc = useQueryClient();
  return (
    <Screen onRefresh={() => qc.invalidateQueries({ queryKey: [...fuelBillKeys.all, "bills"] })}>
      <Tabs tab={tab} setTab={setTab} />
      <RefuelsList onAdd={() => router.push(to("fuel-bill"))} />
    </Screen>
  );
}

type KindFilter = "ALL" | "REFUEL" | "DROP";
function EventsTab({ tab, setTab, focusEvent }: { tab: Tab; setTab: (t: Tab) => void; focusEvent: string | null }) {
  const { colors } = useTheme();
  const [kind, setKind] = useState<KindFilter>("ALL");
  const [unreviewed, setUnreviewed] = useState(false);
  const q = useFuelEvents({ kind: kind === "ALL" ? undefined : kind, unreviewed });
  const [openId, setOpenId] = useState<string | null>(focusEvent);
  const [seenFocus, setSeenFocus] = useState(focusEvent);
  if (focusEvent !== seenFocus) {
    setSeenFocus(focusEvent);
    if (focusEvent) setOpenId(focusEvent);
  }
  const open = useMemo(() => (q.data?.events ?? []).find((e) => e.id === openId) ?? null, [q.data, openId]);
  const missing = Boolean(openId && q.data && !open && openId === focusEvent);
  return (
    <Screen onRefresh={() => q.refetch()}>
      <Tabs tab={tab} setTab={setTab} />
      <Chips<KindFilter>
        label="Event kind"
        value={kind}
        onChange={setKind}
        options={[
          { value: "ALL", label: "All" },
          { value: "REFUEL", label: "Refuels" },
          { value: "DROP", label: "Drops" },
        ]}
      />
      <ToggleRow label="Not reviewed only" value={unreviewed} onChange={setUnreviewed} />
      {missing ? <Alert tone="info">That fuel event is not in this list. Clear the filters or pull to refresh.</Alert> : null}
      <QueryState
        query={q}
        empty={(d) =>
          d.events.length === 0 ? (
            <Card>
              <EmptyState icon={<Fuel size={22} color={colors.mutedForeground} />} title="No refuels or drops" description="They appear here once a bus with a fuel sensor reports them." />
            </Card>
          ) : null
        }
      >
        {(d) => (
          <>
            {d.events.map((e) => (
              <Pressable
                key={e.id}
                onPress={() => setOpenId(e.id)}
                accessibilityRole="button"
                accessibilityLabel={`${e.kind === "DROP" ? "Fuel drop" : "Refuel"}, Bus ${e.busNumber ?? e.busId}, ${formatDateTime(e.at)}`}
                style={({ pressed }) => ({ opacity: pressed ? 0.82 : 1 })}
              >
              <Card>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {e.kind === "DROP" ? <Badge tone="red">Drop</Badge> : <Badge tone="blue">Refuel</Badge>}
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Bus {e.busNumber ?? e.busId}</Text>
                  <View style={{ flex: 1 }} />
                  {e.reviewedAt ? <Badge tone="green">Reviewed</Badge> : <Badge tone="amber">To review</Badge>}
                </View>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{formatDateTime(e.at)}</Text>
                <Text style={[TYPE.body, { color: colors.foreground }]}>{eventLine(e)}</Text>
              </Card>
              </Pressable>
            ))}
          </>
        )}
      </QueryState>
      {open ? <EventSheet event={open} canEdit={Boolean(q.data?.canEdit)} onClose={() => setOpenId(null)} /> : null}
    </Screen>
  );
}

function useToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    void loadStoredSession().then((s) => on && setToken(s?.accessToken ?? null));
    return () => {
      on = false;
    };
  }, []);
  return token;
}
/** The receipt photo, loaded from the API with the session's Bearer token (no public link). */
function Receipt({ eventId, version }: { eventId: string; version: number }) {
  const { colors } = useTheme();
  const token = useToken();
  const [failed, setFailed] = useState(false);
  if (!token || failed) return failed ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Could not load the receipt.</Text> : null;
  return (
    <Image
      source={{ uri: `${API_BASE_URL}/api/transport-admin/fuel/events/${encodeURIComponent(eventId)}/receipt?v=${version}`, headers: { Authorization: `Bearer ${token}` } }}
      onError={() => setFailed(true)}
      resizeMode="contain"
      accessibilityLabel="Fuel bill receipt"
      style={{ width: "100%", height: 260, borderRadius: 12, backgroundColor: colors.subtle }}
    />
  );
}

function EventSheet({ event, canEdit, onClose }: { event: FuelEvent; canEdit: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const [flash, show] = useFlash();
  const update = useUpdateFuelEvent();
  const receipt = useFuelReceipt();
  const [bill, setBill] = useState(event.billPaise != null ? String(event.billPaise / 100) : "");
  const [note, setNote] = useState(event.note ?? "");
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const save = (reviewed?: boolean) => {
    const amount = event.kind === "REFUEL" ? parseRupees(bill) : null;
    if (amount === undefined) return setError("Enter the bill amount in rupees (up to 2 decimals), or leave it empty.");
    setError(null);
    update.mutate(
      { id: event.id, ...(event.kind === "REFUEL" ? { billRupees: amount } : {}), note: note.trim() || null, ...(reviewed !== undefined ? { reviewed } : {}) },
      { onSuccess: () => show(reviewed === undefined ? "Saved." : reviewed ? "Marked reviewed." : "Marked not reviewed."), onError: (e) => setError(errorText(e, "Could not save.")) }
    );
  };
  const onPhoto = (p: CapturedPhoto) => {
    setCamera(false);
    setError(null);
    receipt.mutate(
      { id: event.id, base64: p.base64 },
      { onSuccess: () => (setVersion((v) => v + 1), show("Receipt saved.")), onError: (e) => setError(errorText(e, "Could not save the receipt.")) }
    );
  };
  return (
    <>
      <FormSheet
        open={!camera}
        title={`${event.kind === "DROP" ? "Fuel drop" : "Refuel"} · Bus ${event.busNumber ?? event.busId}`}
        onClose={onClose}
        primaryLabel={canEdit ? (event.reviewedAt ? "Mark not reviewed" : "Mark reviewed") : undefined}
        primaryLoading={update.isPending}
        onPrimary={canEdit ? () => save(!event.reviewedAt) : undefined}
        footer={canEdit ? <Button variant="secondary" label="Save" loading={update.isPending} onPress={() => save()} /> : undefined}
      >
        {flash}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {event.kind === "DROP" && !event.reviewedAt ? (
          <Alert tone="warning" title="Check this bus">
            Fuel left the tank while the bus was stopped. Ask the driver and check the tank.
          </Alert>
        ) : null}
        <KeyValue
          rows={[
            ["When", formatDateTime(event.at)],
            ["Amount", litresText(event.litres)],
            ["Level", event.fuelBefore != null && event.fuelAfter != null ? `${event.fuelBefore.toFixed(1)} → ${event.fuelAfter.toFixed(1)} L` : "Not known"],
            ["Seen from", event.source === "ALARM" ? "Recorder fuel alarm" : "Fuel level"],
            ...(event.kind === "REFUEL" ? ([["Cost", `${rupees(event.costPaise) ?? PRICE_NOT_SET_TEXT}${event.costSource === "PRICE" ? " (litres × price)" : ""}`]] as [string, string][]) : []),
            ...(event.reviewedAt ? ([["Reviewed", `${formatDateTime(event.reviewedAt)}${event.reviewedByName ? ` by ${event.reviewedByName}` : ""}`]] as [string, string][]) : []),
          ]}
        />
        {event.latitude != null && event.longitude != null ? (
          <Button variant="secondary" label="Open the place on a map" onPress={() => void Linking.openURL(`https://www.google.com/maps?q=${event.latitude},${event.longitude}`)} />
        ) : null}
        {event.kind === "REFUEL" ? (
          <Field label="Bill amount (₹)" hint="Overrides litres × price">
            <Input value={bill} editable={canEdit} onChangeText={(t) => setBill(t.replace(/[^0-9.,]/g, ""))} keyboardType="decimal-pad" placeholder="e.g. 4700" />
          </Field>
        ) : null}
        <Field label="Note">
          <Input value={note} editable={canEdit} onChangeText={setNote} maxLength={500} multiline style={{ minHeight: 72, textAlignVertical: "top" }} />
        </Field>
        <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Receipt</Text>
        {event.hasReceipt || version > 0 ? <Receipt eventId={event.id} version={version} /> : <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No receipt yet.</Text>}
        {canEdit ? (
          <Button
            variant="secondary"
            label={receipt.isPending ? "Saving receipt…" : event.hasReceipt || version > 0 ? "Replace receipt photo" : "Take a receipt photo"}
            loading={receipt.isPending}
            icon={<Camera size={16} color={colors.foreground} />}
            onPress={() => setCamera(true)}
          />
        ) : null}
      </FormSheet>
      <CameraCapture open={camera} title="Fuel bill receipt" onClose={() => setCamera(false)} onCaptured={onPhoto} />
    </>
  );
}

function PricesTab({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const { colors } = useTheme();
  const q = useFuelPrices();
  const setPrice = useSetFuelPrice();
  const [flash, show] = useFlash();
  const [campusId, setCampusId] = useState("");
  const [fuelType, setFuelType] = useState<string>("DIESEL");
  const [price, setPriceText] = useState("");
  const [from, setFrom] = useState(istDay());
  const [error, setError] = useState<string | null>(null);
  const campuses = q.data?.campuses ?? [];
  const campus = campusId || campuses[0]?.id || "";
  const names = new Map(campuses.map((c) => [c.id, c.name]));
  const submit = () => {
    const n = parseRupees(price);
    if (!campus) return setError("No campus to set a price for.");
    if (n == null) return setError("Enter the price per litre in rupees.");
    if (!isDate(from)) return setError("Enter the start date as YYYY-MM-DD.");
    setError(null);
    setPrice.mutate(
      { campusId: campus, fuelType, pricePerLitreRupees: n, effectiveFrom: from },
      { onSuccess: () => (setPriceText(""), show("Price saved.")), onError: (e) => setError(errorText(e, "Could not save the price.")) }
    );
  };
  return (
    <Screen onRefresh={() => q.refetch()}>
      <Tabs tab={tab} setTab={setTab} />
      {flash}
      <QueryState query={q}>
        {(d) => (
          <>
            {d.canEdit ? (
              <Card>
                <SectionHead title="Set a price" subtitle="Applies from the date you choose. A refuel with a bill amount uses the bill instead." />
                {error ? <Alert tone="danger">{error}</Alert> : null}
                {campuses.length > 1 ? <OptionPicker label="Campus" value={campus} onChange={setCampusId} options={campuses.map((c) => ({ value: c.id, label: c.name }))} /> : null}
                <OptionPicker label="Fuel type" value={fuelType} onChange={setFuelType} options={FUEL_TYPES.map((f) => ({ value: f, label: FUEL_TYPE_LABELS[f] }))} />
                <Field label={fuelType === "EV" ? "Price per kWh (₹)" : "Price per litre (₹)"}>
                  <Input value={price} onChangeText={(t) => setPriceText(t.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" placeholder="e.g. 92.50" />
                </Field>
                <Field label="From (YYYY-MM-DD)">
                  <Input value={from} onChangeText={setFrom} autoCapitalize="none" placeholder={istDay()} />
                </Field>
                <Button label="Save price" loading={setPrice.isPending} onPress={submit} />
              </Card>
            ) : null}
            <Card>
              <SectionHead title="Prices in force" />
              {currentPrices(d.prices, d.today).length === 0 ? (
                <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{`${PRICE_NOT_SET_TEXT}. Fuel cost shows once a price is set.`}</Text>
              ) : (
                <KeyValue rows={currentPrices(d.prices, d.today).map((p) => [`${names.get(p.campusId) ?? p.campusId} · ${fuelTypeLabel(p.fuelType)}`, `${rupees(p.pricePaisePerL)}/L since ${p.effectiveFrom}`] as [string, string])} />
              )}
            </Card>
            <Card>
              <SectionHead title="History" />
              {d.prices.length === 0 ? (
                <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No prices yet.</Text>
              ) : (
                <KeyValue rows={d.prices.map((p) => [`${p.effectiveFrom} · ${fuelTypeLabel(p.fuelType)}`, `${rupees(p.pricePaisePerL)}/L${p.setByName ? ` · ${p.setByName}` : ""}`] as [string, string])} />
              )}
            </Card>
          </>
        )}
      </QueryState>
    </Screen>
  );
}
