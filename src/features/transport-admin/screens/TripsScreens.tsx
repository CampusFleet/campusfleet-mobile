/**
 * Trips (web /transport-admin/trips, TransportAdminTripsView + TransportAdminTripsDrill) as pushed screens:
 * dates (10 per page, Newer / Older) → shifts of the date (readiness, over-capacity fixes, live merges with
 * Undo) → routes → buses (crew, seats, boarded, cancel a scheduled run) → riders (list or bus layout).
 * Data: /api/transport-admin/trips, /fleet-day, /live-merges, /trips/:id/riders. Schedule trip: dispatch ADD.
 */
import { useEffect, useMemo, useState } from "react";
import { router, Stack, useIsFocused } from "expo-router";
import { Alert as RNAlert, Pressable, Text, View } from "react-native";
import { BusFront, CalendarDays, ChevronLeft, ChevronRight, Clock, Plus, Route as RouteIcon, Trash2, Users } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, IconButton, QueryState, Screen, Skeleton, Stat } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction, useFleetDay, useLiveMerges, useRunRiders, useTripDay, useTripDays } from "../api";
import { errorText, useFlash } from "../components/controls";
import { RidersView } from "../components/Riders";
import { TripForm } from "../components/TripForm";
import { DIRECTION_LABEL, dayLabel, formatDate, formatTime, istDay, runStatusLabel, runStatusTone } from "../lib/format";
import { dayState, groupByRoute, groupByShift, sortByBus, type RunGroup } from "../lib/trip-drill";
import type { FleetRun } from "../types";

function Count({ label, value }: { label: string; value: number | string }) {
  return <Stat label={label} value={value} />;
}

function GroupCard({ g, icon, subtitle, first, onPress }: { g: RunGroup; icon: React.ReactNode; subtitle?: string; first: { label: string; value: number }; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${g.title}. ${subtitle || ""}. ${g.riders} riders, ${g.boarded} boarded`} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" }}>{icon}</View>
          <View style={{ flex: 1 }}>
            <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{g.title}</Text>
            {subtitle ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{subtitle}</Text> : null}
          </View>
          <ChevronRight size={18} color={colors.mutedForeground} />
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Count label={first.label} value={first.value} />
          <Count label="Riders" value={g.riders} />
          <Count label="Boarded" value={g.boarded} />
        </View>
      </Card>
    </Pressable>
  );
}

function NotFound({ what }: { what: string }) {
  const { colors } = useTheme();
  return (
    <Card>
      <EmptyState icon={<CalendarDays size={22} color={colors.mutedForeground} />} title={`${what} not found`} description="It may have been cancelled or moved." action={<Button variant="secondary" label="Go back" onPress={() => router.back()} />} />
    </Card>
  );
}

// ── Dates ──────────────────────────────────────────────────────────────────

export function TripsScreen({ shiftId, day }: { shiftId?: string; day?: string }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const today = istDay();
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [page, setPage] = useState(0);
  const q = useTripDays(cursors[page]);
  const [formOpen, setFormOpen] = useState(Boolean(shiftId));
  const [flash, show] = useFlash();
  useEffect(() => {
    if (shiftId) setFormOpen(true);
  }, [shiftId]);
  return (
    <Screen onRefresh={() => q.refetch()}>
      {flash}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button style={{ flex: 1 }} label="Schedule trip" icon={<Plus size={18} color={colors.primaryForeground} />} onPress={() => setFormOpen(true)} />
        <Button variant="secondary" label="Shifts" icon={<Clock size={16} color={colors.foreground} />} onPress={() => router.push(to("shifts"))} />
      </View>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Pick a date, then a shift, a route and a bus to see who rides it.</Text>
      <QueryState query={q} skeleton={<Skeleton lines={4} height={110} />}>
        {(d) => (
          <>
            {d.days.length === 0 ? (
              <Card>
                <EmptyState icon={<CalendarDays size={22} color={colors.mutedForeground} />} title="No trips yet" description="Trips appear here once the daily plan runs or you schedule one." />
              </Card>
            ) : (
              d.days.map((x) => {
                const st = dayState(x, today);
                return (
                  <Pressable
                    key={x.date}
                    onPress={() => router.push(to(`trips/${x.date}`))}
                    accessibilityRole="button"
                    accessibilityLabel={`${dayLabel(x.date, today)}, ${formatDate(x.date)}, ${st.label}, ${x.runs} trips`}
                    style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
                  >
                    <Card>
                      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{dayLabel(x.date, today)}</Text>
                          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{formatDate(x.date)}</Text>
                        </View>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </View>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <Count label="Trips" value={x.runs} />
                        <Count label="Shifts" value={x.shifts} />
                        <Count label="Buses" value={x.buses} />
                      </View>
                    </Card>
                  </Pressable>
                );
              })
            )}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Button variant="secondary" label="Newer" disabled={page === 0} icon={<ChevronLeft size={16} color={colors.foreground} />} onPress={() => setPage((p) => Math.max(0, p - 1))} />
              <Text style={[TYPE.label, { color: colors.mutedForeground, flex: 1, textAlign: "center" }]}>Page {page + 1}</Text>
              <Button
                variant="secondary"
                label="Older"
                disabled={!d.nextBefore}
                onPress={() => {
                  setCursors((c) => [...c.slice(0, page + 1), d.nextBefore]);
                  setPage((p) => p + 1);
                }}
              />
            </View>
          </>
        )}
      </QueryState>
      <TripForm open={formOpen} onClose={() => setFormOpen(false)} initial={{ shiftId: shiftId || "", date: day || today }} onDone={(m) => show(m)} />
    </Screen>
  );
}

// ── Shifts of a date ───────────────────────────────────────────────────────

export function TripDayScreen({ day }: { day: string }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const today = istDay();
  const runsQ = useTripDay(day);
  const fleetDay = useFleetDay(day);
  const focused = useIsFocused();
  const merges = useLiveMerges(day, day === today, focused);
  const [flash, show] = useFlash();
  const [formOpen, setFormOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (day !== today) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [day, today]);
  const decide = useAction((b: { id: string; decision: "APPROVE" | "DISMISS" }) => api.post<any>("/api/transport-admin/fleet-day", b), {
    invalidate: [taKeys.fleetDay(day), taKeys.tripDay(day)],
  });
  const undo = useAction((id: string) => api.post<any>("/api/transport-admin/live-merges", { id, action: "UNDO" }), {
    invalidate: [taKeys.liveMerges(day), taKeys.tripDay(day), taKeys.fleetLive],
  });
  const shownMerges = (merges.data || []).filter((m) => m.status === "PENDING" || (m.status === "DONE" && now - Date.parse(m.execute_at) < 30 * 60_000));
  const fixes = (fleetDay.data?.suggestions || []).filter((s) => s.status === "PENDING");
  return (
    <Screen onRefresh={() => Promise.all([runsQ.refetch(), fleetDay.refetch(), merges.refetch()])}>
      <Stack.Screen options={{ title: `${dayLabel(day, today)}, ${formatDate(day)}` }} />
      {flash}
      {shownMerges.map((m) => {
        const left = Math.max(0, Math.ceil((Date.parse(m.execute_at) - now) / 1000));
        return (
          <View key={m.id} style={{ gap: 8 }}>
            <Alert
              tone={m.status === "PENDING" ? "warning" : "info"}
              title={m.status === "PENDING" ? `Merging Bus ${m.from_bus} into Bus ${m.to_bus}${left ? ` in ${left} s` : " now"}` : `Bus ${m.from_bus} merged into Bus ${m.to_bus}`}
            >
              {`${m.moving} ${m.moving === 1 ? "rider changes" : "riders change"} bus at ${m.merge_stop_name || "the merge stop"}.`}
            </Alert>
            {m.status === "PENDING" && left > 0 ? (
              <Button
                variant="secondary"
                label="Undo merge"
                loading={undo.isPending}
                onPress={() =>
                  undo.mutate(m.id, {
                    onSuccess: () => show("Merge cancelled. Both buses carry on."),
                    onError: (e) => show(errorText(e, "Could not undo."), "danger"),
                  })
                }
              />
            ) : null}
          </View>
        );
      })}
      {fixes.map((s) => (
        <View key={s.id} style={{ gap: 8 }}>
          <Alert tone="warning" title={`${s.placeName}: over capacity by ${s.overBy}`}>
            {s.toName
              ? `Suggested: Bus ${s.busNumber ?? ""} sleeps at ${s.toName} tonight${s.extraEmptyMin ? ` (+${s.extraEmptyMin} min empty drive)` : ""}.`
              : "No depot of this campus has room. Free a bay or keep the plan."}
          </Alert>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {s.toName ? (
              <Button
                style={{ flex: 1 }}
                label="Approve"
                disabled={decide.isPending}
                onPress={() => decide.mutate({ id: s.id, decision: "APPROVE" }, { onSuccess: () => show("Fix applied."), onError: (e) => show(errorText(e), "danger") })}
              />
            ) : null}
            <Button
              style={{ flex: 1 }}
              variant="secondary"
              label={s.toName ? "Keep plan" : "Dismiss"}
              disabled={decide.isPending}
              onPress={() => decide.mutate({ id: s.id, decision: "DISMISS" }, { onSuccess: () => show("Kept as planned."), onError: (e) => show(errorText(e), "danger") })}
            />
          </View>
        </View>
      ))}
      {day >= today ? <Button variant="secondary" label="Schedule trip on this date" icon={<Plus size={16} color={colors.foreground} />} onPress={() => setFormOpen(true)} /> : null}
      <QueryState query={runsQ} skeleton={<Skeleton lines={3} height={120} />}>
        {(runs) => {
          const groups = groupByShift(runs);
          if (!groups.length) return <Card><EmptyState icon={<Clock size={22} color={colors.mutedForeground} />} title="No trips on this date" description="Schedule a trip, or check another date." /></Card>;
          return groups.map((g) => {
            const s = g.runs[0].shift;
            const ready = fleetDay.data?.readiness.find((x) => x.shiftId === g.key);
            const readyText = ready ? (ready.withBus === ready.runs ? "Every run has a bus" : ready.short.map((p) => `${p.count} short at ${p.name}`).join(", ")) : null;
            const sub = [s?.start ? `${formatTime(s.start)}${s.end ? ` – ${formatTime(s.end)}` : ""}` : "Booking time not set", s?.direction ? DIRECTION_LABEL[s.direction] : null, readyText]
              .filter(Boolean)
              .join(" · ");
            return (
              <GroupCard
                key={g.key}
                g={g}
                icon={<Clock size={20} color={colors.primary} />}
                subtitle={sub}
                first={{ label: "Routes", value: new Set(g.runs.map((r) => r.routeId)).size }}
                onPress={() => router.push(to(`trips/${day}/${encodeURIComponent(g.key)}`))}
              />
            );
          });
        }}
      </QueryState>
      <TripForm open={formOpen} onClose={() => setFormOpen(false)} initial={{ date: day }} onDone={(m) => show(m)} />
    </Screen>
  );
}

// ── Routes of a shift ──────────────────────────────────────────────────────

export function TripShiftScreen({ day, shiftId }: { day: string; shiftId: string }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const runsQ = useTripDay(day);
  return (
    <Screen onRefresh={() => runsQ.refetch()}>
      <QueryState query={runsQ} skeleton={<Skeleton lines={3} height={120} />}>
        {(runs) => {
          const shift = groupByShift(runs).find((g) => g.key === shiftId);
          if (!shift) return <NotFound what="Shift" />;
          const routes = groupByRoute(shift.runs);
          return (
            <>
              <Stack.Screen options={{ title: shift.title }} />
              {routes.map((g) => (
                <GroupCard
                  key={g.key}
                  g={g}
                  icon={<RouteIcon size={20} color={colors.primary} />}
                  first={{ label: "Buses", value: g.runs.length }}
                  onPress={() => router.push(to(`trips/${day}/${encodeURIComponent(shiftId)}/${encodeURIComponent(g.key)}`))}
                />
              ))}
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}

// ── Buses of a route ───────────────────────────────────────────────────────

export function TripRouteScreen({ day, shiftId, routeId }: { day: string; shiftId: string; routeId: string }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const today = istDay();
  const runsQ = useTripDay(day);
  const [flash, show] = useFlash();
  const cancel = useAction((tripId: string) => api.post<any>("/api/transport-manager/dispatch", { action: "CANCEL", tripId }), {
    invalidate: [taKeys.tripDay(day), ["ta", "trip-days"], taKeys.fleetLive, taKeys.fleetPlan],
    clientState: true,
  });
  const askCancel = (r: FleetRun) =>
    RNAlert.alert(
      `Cancel Bus ${r.bus?.number ?? ""}, ${r.shift?.name || "this shift"}?`,
      "The run is removed from the schedule. Its riders are moved to another bus on the route when there is room, or told.",
      [
        { text: "Keep run", style: "cancel" },
        {
          text: "Cancel run",
          style: "destructive",
          onPress: () => cancel.mutate(r.tripId, { onSuccess: () => show(`Bus ${r.bus?.number ?? ""} run cancelled.`), onError: (e) => show(errorText(e, "Could not cancel the run."), "danger") }),
        },
      ]
    );
  return (
    <Screen onRefresh={() => runsQ.refetch()}>
      {flash}
      <QueryState query={runsQ} skeleton={<Skeleton lines={3} height={150} />}>
        {(runs) => {
          const shift = groupByShift(runs).find((g) => g.key === shiftId);
          const route = shift ? groupByRoute(shift.runs).find((g) => g.key === routeId) : null;
          if (!route) return <NotFound what="Route" />;
          return (
            <>
              <Stack.Screen options={{ title: route.title }} />
              {sortByBus(route.runs).map((r) => {
                const cap = r.bus?.capacity || 0;
                const pct = cap ? Math.min(100, Math.round((r.riders.assigned / cap) * 100)) : 0;
                const open = () => router.push(to(`trips/run/${encodeURIComponent(r.tripId)}`, { day }));
                return (
                  <Card key={r.tripId}>
                    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`Bus ${r.bus?.number ?? "not set"}, ${runStatusLabel(r.status)}. See riders`} style={{ gap: 8 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                        <BusFront size={20} color={colors.primary} />
                        <View style={{ flex: 1 }}>
                          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>Bus {r.bus?.number ?? "not set"}</Text>
                          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{r.bus?.registrationNo || "Plate not set"}</Text>
                        </View>
                        <Badge tone={runStatusTone(r.status)}>{runStatusLabel(r.status)}</Badge>
                      </View>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                        Driver: {r.driverName || "Not set"} · Conductor: {r.conductorName || "Not set"}
                      </Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                        {r.riders.assigned} of {cap || "?"} seats · {r.riders.boarded} boarded{r.riders.absent ? ` · ${r.riders.absent} absent` : ""}
                      </Text>
                      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.subtle, overflow: "hidden" }} accessibilityElementsHidden>
                        <View style={{ height: 8, width: `${pct}%`, backgroundColor: colors.primary }} />
                      </View>
                    </Pressable>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <Button style={{ flex: 1 }} variant="secondary" label="See riders" icon={<Users size={16} color={colors.foreground} />} onPress={open} />
                      {day >= today && r.status === "SCHEDULED" && r.shift?.direction !== "CAMPUS_TO_CAMPUS" ? (
                        <IconButton label={`Cancel the run of Bus ${r.bus?.number ?? ""}`} icon={<Trash2 size={18} color={colors.danger} />} onPress={() => askCancel(r)} />
                      ) : null}
                    </View>
                  </Card>
                );
              })}
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}

// ── Riders of a run ────────────────────────────────────────────────────────

export function TripRunScreen({ tripId, day }: { tripId: string; day?: string }) {
  const { colors } = useTheme();
  const ridersQ = useRunRiders(tripId);
  const dayQ = useTripDay(day || null);
  const run = useMemo(() => (dayQ.data || []).find((r) => r.tripId === tripId) || null, [dayQ.data, tripId]);
  return (
    <Screen onRefresh={() => Promise.all([ridersQ.refetch(), dayQ.refetch()])}>
      <QueryState query={ridersQ} skeleton={<Skeleton lines={3} height={120} />}>
        {(d) => {
          const assigned = run?.riders.assigned ?? d.riders.length;
          const boarded = run?.riders.boarded ?? d.riders.filter((p) => ["BOARDED", "ALIGHTED", "COMPLETED"].includes(p.status)).length;
          const absent = run?.riders.absent ?? d.riders.filter((p) => p.status === "ABSENT").length;
          const status = run?.status ?? d.trip.status;
          return (
            <>
              <Stack.Screen options={{ title: `Bus ${d.trip.bus?.busNumber ?? run?.bus?.number ?? ""}` }} />
              <Card>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]}>Bus {d.trip.bus?.busNumber ?? "not set"}</Text>
                  <Badge tone={runStatusTone(status)}>{runStatusLabel(status)}</Badge>
                </View>
                <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                  {[d.trip.shift?.name, d.trip.shift?.startTime ? formatTime(d.trip.shift.startTime) : null, d.trip.route?.name].filter(Boolean).join(" · ")}
                </Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                  Driver: {d.trip.driverName || "Not set"} · Conductor: {d.trip.conductorName || "Not set"}
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Count label="Riders" value={assigned} />
                  <Count label="Boarded" value={boarded} />
                  <Count label="Absent" value={absent} />
                </View>
              </Card>
              <RidersView riders={d.riders} trip={d.trip} />
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}
