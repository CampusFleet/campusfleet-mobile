/**
 * Teacher commute (web /teacher/commute: CommuteHome with audience "teacher", /api/teacher/ride*) and
 * teacher Account (web /teacher/settings: profile + TeacherBusSettings + the shared sections).
 */
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { BusFront, UserRound } from "lucide-react-native";
import { Alert, Button, Card, Field, Input, QueryState, Screen, Skeleton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { AccountScreen } from "@/features/shared/AccountScreen";
import { InterCampusInvites } from "@/features/shared/InterCampusInvites";
import { useSessionUser, useUpdateProfile } from "@/features/shared/api";
import { CommuteView } from "@/features/shared/commute/CommuteView";
import { useRide, useRideLive } from "@/features/shared/commute/api";
import { CardHeader, Chip, PickerField, Toggle } from "@/features/shared/ui";
import { useRideSettings, useSaveRideSettings } from "./api";

export function TeacherCommuteScreen() {
  const ride = useRide("teacher");
  const live = useRideLive("teacher", ride.data);
  return (
    <Screen onRefresh={() => Promise.all([ride.refetch(), live.refetch()])}>
      <InterCampusInvites onResponded={() => void ride.refetch()} />
      <QueryState query={ride} skeleton={<Skeleton lines={3} height={120} />}>
        {(r) => (
          <CommuteView
            audience="teacher"
            ride={r}
            live={live.data}
            refreshing={ride.isRefetching || live.isRefetching}
            onRefresh={() => void Promise.all([ride.refetch(), live.refetch()])}
          />
        )}
      </QueryState>
    </Screen>
  );
}

export function TeacherAccountScreen() {
  return (
    <AccountScreen>
      <TeacherProfileCard />
      <TeacherBusCard />
    </AccountScreen>
  );
}

function TeacherProfileCard() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const session = useSessionUser();
  const save = useUpdateProfile();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (ready || session.isLoading) return;
    setName(session.data?.fullName || user?.fullName || "");
    setPhone(session.data?.phone || "");
    setReady(true);
  }, [session.data, session.isLoading, user?.fullName, ready]);
  return (
    <Card>
      <CardHeader icon={<UserRound size={20} color={colors.primary} />} title="Profile details" />
      <Field label="Full name">
        <Input value={name} onChangeText={setName} autoComplete="name" maxLength={100} />
      </Field>
      <Field
        label="Phone number"
        hint={session.data?.phone ? "Used by the transport office and your bus crew." : "Enter your phone number to save. Saving replaces the number the transport office has."}
      >
        <Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={16} />
      </Field>
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      <Button
        label="Save profile"
        loading={save.isPending}
        onPress={() => {
          if (name.trim().length < 2) return setMsg({ ok: false, text: "Full name must be at least 2 characters." });
          // The server replaces the phone with what is sent; never send an empty one by accident.
          if (!/^\+?[0-9][0-9\s-]{8,14}$/.test(phone.trim())) return setMsg({ ok: false, text: "Enter a valid phone number." });
          save.mutate(
            { fullName: name.trim(), phone: phone.trim() },
            { onSuccess: (d) => setMsg({ ok: true, text: d?.message || "Profile saved." }), onError: (e) => setMsg({ ok: false, text: e.message }) }
          );
        }}
      />
    </Card>
  );
}

const WEEK = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;

function TeacherBusCard() {
  const { colors } = useTheme();
  const q = useRideSettings();
  const save = useSaveRideSettings();
  const [routeId, setRouteId] = useState("");
  const [stopId, setStopId] = useState("");
  const [inId, setInId] = useState("");
  const [outId, setOutId] = useState("");
  const [days, setDays] = useState<string[]>(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"]);
  const [active, setActive] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const s = q.data?.settings;
    if (!s) return;
    setRouteId(s.routeId || "");
    setStopId(s.stopId || "");
    setInId(s.incomingShiftId || "");
    setOutId(s.outgoingShiftId || "");
    if (s.days.length) setDays(s.days);
    setActive(s.isActive);
  }, [q.data]);

  const stops = useMemo(() => q.data?.routes.find((r) => r.id === routeId)?.stops ?? [], [q.data, routeId]);
  const label = (s: { name: string; startTime: string | null }) => (s.startTime ? `${s.startTime} · ${s.name}` : s.name);

  return (
    <Card>
      <CardHeader
        icon={<BusFront size={20} color={colors.primary} />}
        title="My bus"
        info={{ text: "Pick your route, stop, buses and days. The boarding chart puts you on that bus and gives teachers the front seats first." }}
      />
      <QueryState query={q} skeleton={<Skeleton lines={2} height={52} />}>
        {(d) =>
          !d.ready ? (
            <Alert tone="warning">Bus booking for teachers is being set up. Please check again later.</Alert>
          ) : (
            <>
              <Field label="Route">
                <PickerField
                  title="Route"
                  placeholder="Choose route"
                  value={routeId}
                  onChange={(v) => {
                    setRouteId(v);
                    setStopId("");
                  }}
                  options={d.routes.map((r) => ({ value: r.id, label: r.name }))}
                />
              </Field>
              <Field label="Pickup stop">
                <PickerField title="Pickup stop" placeholder={routeId ? "Choose stop" : "Choose a route first"} disabled={!routeId} value={stopId} onChange={setStopId} options={stops.map((s) => ({ value: s.id, label: s.name }))} />
              </Field>
              <Field label="Morning bus (to campus)">
                <PickerField title="Morning bus" placeholder="I don't take it" value={inId} onChange={setInId} options={[{ value: "", label: "I don't take it" }, ...d.incomingShifts.map((s) => ({ value: s.id, label: label(s) }))]} />
              </Field>
              <Field label="Bus home (from campus)">
                <PickerField title="Bus home" placeholder="I don't take it" value={outId} onChange={setOutId} options={[{ value: "", label: "I don't take it" }, ...d.outgoingShifts.map((s) => ({ value: s.id, label: label(s) }))]} />
              </Field>
              <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Days</Text>
              <View style={styles.days}>
                {WEEK.map((day) => {
                  const on = days.includes(day);
                  return (
                    <Chip
                      key={day}
                      label={day.slice(0, 3)}
                      accessibilityLabel={day.charAt(0) + day.slice(1).toLowerCase()}
                      selected={on}
                      onPress={() => setDays((cur) => (on ? cur.filter((x) => x !== day) : [...cur, day]))}
                    />
                  );
                })}
              </View>
              <Toggle label="I use the bus" value={active} onChange={setActive} />
              {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
              <Button
                label="Save bus settings"
                loading={save.isPending}
                disabled={!routeId || !stopId || (!inId && !outId) || days.length === 0}
                onPress={() =>
                  save.mutate(
                    { routeId, stopId, incomingShiftId: inId || null, outgoingShiftId: outId || null, days, isActive: active },
                    { onSuccess: (r) => setMsg({ ok: true, text: r?.message || "Saved." }), onError: (e) => setMsg({ ok: false, text: e.message }) }
                  )
                }
              />
            </>
          )
        }
      </QueryState>
    </Card>
  );
}

const styles = StyleSheet.create({
  days: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
});
