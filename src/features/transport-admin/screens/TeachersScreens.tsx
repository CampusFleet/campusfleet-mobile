/**
 * Teachers on the bus (web /transport-admin/teachers, TeacherRidesView + TeacherBusSettings): who rides where,
 * and each teacher's route, pickup stop, morning / evening shift, weekdays and on/off.
 * GET/PUT /api/transport-manager/teacher-rides[?userId=].
 */
import { useEffect, useMemo, useState } from "react";
import { router, Stack } from "expo-router";
import { Text } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Card, EmptyState, ListRow, QueryState, Screen, Button } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction } from "../api";
import { DayToggles, errorText, OptionPicker, SearchField, ToggleRow, useFlash, usePaged } from "../components/controls";
import { formatTime } from "../lib/format";

interface Row {
  userId: string;
  name: string;
  email: string | null;
  routeName: string | null;
  stopName: string | null;
  active: boolean;
}
interface Options {
  ready: boolean;
  settings: { routeId: string | null; stopId: string | null; incomingShiftId: string | null; outgoingShiftId: string | null; days: string[]; isActive: boolean } | null;
  routes: { id: string; name: string; stops: { id: string; name: string }[] }[];
  incomingShifts: { id: string; name: string; startTime: string | null }[];
  outgoingShifts: { id: string; name: string; startTime: string | null }[];
}
const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
type Day = (typeof DAYS)[number];

export function TeachersScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const q = useQuery({ queryKey: taKeys.teacherRides, queryFn: async () => (await api.get<{ teachers: Row[] }>("/api/transport-manager/teacher-rides")).teachers || [] });
  const [s, setS] = useState("");
  const shown = useMemo(() => (q.data || []).filter((r) => !s.trim() || `${r.name} ${r.email || ""}`.toLowerCase().includes(s.trim().toLowerCase())), [q.data, s]);
  const paged = usePaged(shown, 40);
  return (
    <Screen onRefresh={() => q.refetch()}>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Teachers are seated first, in the front teacher seats.</Text>
      <SearchField value={s} onChange={setS} placeholder="Name or email" label="Search teachers" />
      <QueryState query={q}>
        {() =>
          shown.length === 0 ? (
            <Card>
              <EmptyState icon={<GraduationCap size={22} color={colors.mutedForeground} />} title="No teachers found" description={s ? "Try a different name or clear the search." : "No teacher has bus settings yet."} />
            </Card>
          ) : (
            <>
              {paged.items.map((r) => (
                <ListRow
                  key={r.userId}
                  label={r.name}
                  hint={r.routeName ? `${r.routeName} · ${r.stopName || "Stop not set"}` : "No bus set"}
                  right={r.routeName ? <Badge tone={r.active ? "green" : "neutral"}>{r.active ? "Rides" : "Paused"}</Badge> : <Badge>Not set</Badge>}
                  onPress={() => router.push(to(`teachers/${encodeURIComponent(r.userId)}`, { name: r.name }))}
                />
              ))}
              {paged.more}
            </>
          )
        }
      </QueryState>
    </Screen>
  );
}

export function TeacherRideScreen({ userId, name }: { userId: string; name?: string }) {
  const { colors } = useTheme();
  const q = useQuery({ queryKey: taKeys.teacherRide(userId), queryFn: () => api.get<Options>("/api/transport-manager/teacher-rides", { query: { userId } }) });
  const [flash, show] = useFlash();
  const [routeId, setRouteId] = useState("");
  const [stopId, setStopId] = useState("");
  const [inId, setInId] = useState("");
  const [outId, setOutId] = useState("");
  const [days, setDays] = useState<Day[]>(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"]);
  const [active, setActive] = useState(true);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const st = q.data?.settings;
    if (!st || loaded) return;
    setLoaded(true);
    setRouteId(st.routeId || "");
    setStopId(st.stopId || "");
    setInId(st.incomingShiftId || "");
    setOutId(st.outgoingShiftId || "");
    if (st.days?.length) setDays(st.days as Day[]);
    setActive(st.isActive);
  }, [q.data, loaded]);
  const save = useAction(
    () => api.put<{ message?: string }>("/api/transport-manager/teacher-rides", { userId, routeId, stopId, incomingShiftId: inId || null, outgoingShiftId: outId || null, days, isActive: active }),
    { invalidate: [taKeys.teacherRides, taKeys.teacherRide(userId)] }
  );
  const stops = q.data?.routes.find((r) => r.id === routeId)?.stops || [];
  const shiftOpt = (s: { id: string; name: string; startTime: string | null }) => ({ value: s.id, label: s.name, hint: s.startTime ? formatTime(s.startTime) : undefined });
  return (
    <Screen onRefresh={() => q.refetch()}>
      <Stack.Screen options={{ title: name || "Teacher" }} />
      {flash}
      <QueryState query={q}>
        {(opt) =>
          !opt.ready ? (
            <Alert tone="warning">Bus booking for teachers is being set up. Please check again later.</Alert>
          ) : (
            <Card>
              <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>Bus settings</Text>
              <OptionPicker label="Route" value={routeId} onChange={(v) => (setRouteId(v), setStopId(""))} searchable options={opt.routes.map((r) => ({ value: r.id, label: r.name }))} />
              <OptionPicker label="Pickup stop" value={stopId} onChange={setStopId} disabled={!routeId} placeholder={routeId ? "Choose stop" : "Choose a route first"} searchable options={stops.map((s) => ({ value: s.id, label: s.name }))} />
              <OptionPicker label="Morning bus (to campus)" value={inId} onChange={setInId} options={[{ value: "", label: "Does not take it" }, ...opt.incomingShifts.map(shiftOpt)]} />
              <OptionPicker label="Bus home (from campus)" value={outId} onChange={setOutId} options={[{ value: "", label: "Does not take it" }, ...opt.outgoingShifts.map(shiftOpt)]} />
              <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Days</Text>
              <DayToggles label="Days" days={[...DAYS]} value={(d) => days.includes(d)} onToggle={(d) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]))} />
              <ToggleRow label="Uses the bus" value={active} onChange={setActive} />
              <Button
                label="Save bus settings"
                loading={save.isPending}
                disabled={!routeId || !stopId || (!inId && !outId) || days.length === 0}
                onPress={() => save.mutate(undefined, { onSuccess: (d) => show(d?.message || "Saved."), onError: (e) => show(errorText(e, "Could not save."), "danger") })}
              />
            </Card>
          )
        }
      </QueryState>
    </Screen>
  );
}
