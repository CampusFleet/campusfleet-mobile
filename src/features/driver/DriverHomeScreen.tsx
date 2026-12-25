import { CallAlertPermissionCard } from "@/components/CallAlertPermissionCard";
/**
 * /driver: the driver console (platform src/components/driver/DriverConsole.tsx). The trip (and so the bus) is
 * whatever the transport manager assigned today. Trip state → POST /api/crew/trip, GPS → POST /api/telematics/live
 * (background task, ./location-task.ts), incidents → POST /api/crew/sos. Primary actions are 56 pt.
 */
import { useState } from "react";
import { Alert as NativeAlert, Linking, Platform, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { AlertTriangle, CheckCircle2, CircleHelp, Fuel, Hand, LocateFixed, MapPin, Navigation, Play, ShieldAlert, Square } from "lucide-react-native";
import { Alert, Badge, Button, Card, ListRow, QueryState, Screen, SectionTitle, Stat } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useBoardingLocks, useDuty, useOccupancy, useTripAction } from "@/features/crew/api";
import { NoTrip, PastStopAlerts, TodayRuns } from "@/features/crew/components/CrewCards";
import { SosSheet } from "@/features/crew/components/SosSheet";
import { OfflineMapPrompt } from "@/features/shared/OfflineMapCard";
import { toast } from "@/features/crew/components/Toast";
import { clock, distanceMeters, formatDistance, hhmm, tripPhase } from "@/features/crew/derive";
import type { CrewDuty } from "@/features/crew/schemas";
import { useDriverGps } from "./useDriverGps";

export function DriverHomeScreen() {
  const duty = useDuty({ pollMs: 15_000 });
  return (
    <Screen onRefresh={() => duty.refetch()}>
      <CallAlertPermissionCard />
      <OfflineMapPrompt />
      <QueryState query={duty}>{(d) => (d.trip ? <Console duty={d} /> : <NoTripView duty={d} />)}</QueryState>
    </Screen>
  );
}

function NoTripView({ duty }: { duty: CrewDuty }) {
  const to = usePortalHref();
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <>
      <NoTrip duty={duty} role="driver" />
      {duty.trips.length > 0 ? (
        <ListRow label="Add fuel bill" hint="Photo of the pump bill, next to the bus" icon={<Fuel size={18} color={colors.primary} />} onPress={() => router.push(to("fuel-bill"))} />
      ) : null}
      <ListRow label="How it works" hint="Read this before your first run" icon={<CircleHelp size={18} color={colors.primary} />} onPress={() => router.push(to("help"))} />
    </>
  );
}

function Console({ duty }: { duty: CrewDuty }) {
  const { colors } = useTheme();
  const router = useRouter();
  const to = usePortalHref();
  const trip = duty.trip!;
  const gps = useDriverGps(trip, duty.me.name);
  const tripAction = useTripAction(trip.id);
  const locks = useBoardingLocks();
  const occupancy = useOccupancy(locks.data?.faceId ? trip.bus.id : null);
  const [sosOpen, setSosOpen] = useState(false);

  const stops = [...(trip.route?.stops ?? [])].sort((a, b) => a.order - b.order);
  const idx = Math.min(trip.currentStopIndex ?? 0, Math.max(0, stops.length - 1));
  const phase = tripPhase(trip);
  const running = phase === "RUNNING";
  const nextStop = stops[idx];
  const fix = gps.fix;
  const distToNext = fix && nextStop?.latitude != null && nextStop?.longitude != null ? distanceMeters(fix, { latitude: nextStop.latitude, longitude: nextStop.longitude }) : null;
  const onboard = duty.manifest.filter((p) => p.status === "BOARDED").length;
  const alighted = duty.manifest.filter((p) => p.status === "ALIGHTED").length;
  const pickups = (stopId: string) => duty.manifest.filter((p) => p.boardingStopId === stopId && p.status !== "ABSENT").length;
  const canArrive = running && idx < stops.length - 1;
  const busy = tripAction.isPending;
  const allowed = gps.permission === "granted-always" || gps.permission === "granted-foreground";

  const run = async (action: "START" | "SET_STOP" | "END", stopIndex?: number) => {
    try {
      await tripAction.mutateAsync({ action, stopIndex });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update the trip.", "error");
      return false;
    }
  };

  const startTrip = async () => {
    let perm = gps.permission;
    if (!allowed) perm = await gps.request();
    if (!(await run("START"))) return;
    if (perm === "granted-always" || perm === "granted-foreground") {
      try {
        await gps.start({ ...trip, status: "IN_PROGRESS", currentStopIndex: 0 });
        toast(`Trip started. Sharing Bus ${trip.bus.busNumber} location.`);
      } catch (e) {
        toast(e instanceof Error ? e.message : "Trip started, but GPS could not start.", "error");
      }
    } else {
      toast("Trip started, but location is off. Students cannot see the bus.", "error");
    }
  };

  const endTrip = () =>
    NativeAlert.alert("End this trip?", "Bus location sharing stops and the trip is marked completed.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "End trip",
        style: "destructive",
        onPress: async () => {
          if (await run("END")) {
            await gps.stop();
            toast("Trip completed.");
          }
        },
      },
    ]);

  const navigate = () => {
    if (nextStop?.latitude == null || nextStop.longitude == null) return;
    void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${nextStop.latitude},${nextStop.longitude}&travelmode=driving`);
  };

  const statusBadge = running ? <Badge tone="green" dot>On route</Badge> : phase === "COMPLETED" ? <Badge>Done</Badge> : <Badge tone="amber">Not started</Badge>;

  return (
    <>
      <TodayRuns trips={duty.trips} currentId={trip.id} />

      {phase !== "COMPLETED" ? <LocationPermissionCard permission={gps.permission} onAllow={gps.request} /> : null}

      <Card>
        <View style={styles.tripHead}>
          <View style={[styles.busTile, { backgroundColor: colors.primary }]} accessible={false}>
            <Text style={[TYPE.label, { color: colors.primaryForeground }]}>Bus</Text>
            <Text style={[TYPE.busHero, { color: colors.primaryForeground, fontSize: 24, lineHeight: 28 }]}>{trip.bus.busNumber}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground }]} numberOfLines={2}>
              {trip.route?.name || "Route not set"}
            </Text>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={2}>
              {[`Bus ${trip.bus.busNumber}`, trip.shift?.name, trip.shift?.startTime ? `${hhmm(trip.shift.startTime)}–${hhmm(trip.shift.endTime)}` : null, trip.bus.registrationNo || null].filter(Boolean).join(" · ")}
            </Text>
            {trip.conductorName ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{`Conductor: ${trip.conductorName}`}</Text> : null}
          </View>
          {statusBadge}
        </View>

        <View style={styles.stats}>
          <Stat label="Speed" value={`${fix?.speedKmh ?? 0} km/h`} />
          <Stat label={alighted > 0 ? `On board · ${alighted} off` : "On board"} value={`${onboard}/${trip.bus.capacity || "?"}`} />
          <Stat label="GPS" value={fix ? (fix.accuracy != null ? `±${fix.accuracy} m` : "Fix") : "No fix"} tone={fix ? "success" : "warning"} />
        </View>

        {running ? <SharingLine status={gps.status} allowed={allowed} /> : null}
        {!fix && allowed && gps.searching ? <Alert tone="info">Searching for GPS… Move to open sky if it takes long.</Alert> : null}
        <PastStopAlerts alerts={duty.pastStopAlerts} />

        {phase === "COMPLETED" ? (
          <Alert tone="success" title="Trip completed">{duty.trips.some((t) => t.status !== "COMPLETED") ? "Your next run shows here when it is current." : "No more runs today."}</Alert>
        ) : !running ? (
          <Button variant="success" size="lg" block label="Start trip" icon={<Play size={20} color="#fff" />} loading={busy} onPress={() => void startTrip()} />
        ) : (
          <View style={{ gap: SPACING.sm }}>
            {canArrive && nextStop ? (
              <Button size="lg" block label={`Arrived at ${nextStop.name}`} icon={<MapPin size={20} color={colors.primaryForeground} />} loading={busy} onPress={() => void run("SET_STOP", idx + 1)} />
            ) : null}
            <View style={styles.pair}>
              {nextStop?.latitude != null ? (
                <Button variant="secondary" size="lg" style={{ flex: 1 }} label="Navigate" icon={<Navigation size={20} color={colors.foreground} />} onPress={navigate} accessibilityHint="Opens driving directions to the next stop" />
              ) : null}
              <Button variant="secondary" size="lg" style={{ flex: 1 }} label="End trip" icon={<Square size={20} color={colors.foreground} />} disabled={busy} onPress={endTrip} />
            </View>
          </View>
        )}
      </Card>

      <Button variant="danger" size="lg" block label="SOS · Report a problem" icon={<AlertTriangle size={20} color={colors.danger} />} onPress={() => setSosOpen(true)} />

      {stops.length > 0 ? (
        <Card>
          <SectionTitle>Stops</SectionTitle>
          {stops.map((s, i) => {
            const done = running && i < idx;
            const current = running && i === idx;
            const count = pickups(s.stopId);
            return (
              <View
                key={s.stopId}
                accessible
                accessibilityLabel={`${i + 1}. ${s.name}${done ? ", passed" : current ? ", next stop" : ""}${count ? `, ${count} to pick up` : ""}${!done && !current && s.skipped ? ", no riders, can skip" : ""}`}
                style={[styles.stopRow, current && { backgroundColor: colors.brandSoft }]}
              >
                <View style={[styles.stopNum, { backgroundColor: done ? colors.success : current ? colors.primary : colors.subtle }]}>
                  {done ? <CheckCircle2 size={16} color="#fff" /> : <Text style={[TYPE.labelStrong, { color: current ? colors.primaryForeground : colors.mutedForeground }]}>{i + 1}</Text>}
                </View>
                <Text style={[TYPE.body, { flex: 1, color: done ? colors.mutedForeground : colors.foreground, fontWeight: done ? "400" : "600", textDecorationLine: done ? "line-through" : "none" }]} numberOfLines={2}>
                  {s.name}
                </Text>
                {current ? <Badge tone="blue">Next</Badge> : null}
                {!done && !current && s.skipped ? <Badge>No riders, can skip</Badge> : null}
                {current && distToNext != null ? <Text style={[TYPE.bodyStrong, { color: colors.primary }]}>{formatDistance(distToNext)}</Text> : null}
                {count > 0 ? <Badge>{`${count} pick up`}</Badge> : null}
              </View>
            );
          })}
        </Card>
      ) : null}

      {locks.data?.faceId ? (
        <Card>
          <SectionTitle>Door camera</SectionTitle>
          {occupancy.data ? (
            <View style={styles.stats}>
              <Stat label="On board (cameras)" value={occupancy.data.onboard} />
              <Stat label="Stepped out" value={occupancy.data.roaming} />
              <Stat label="Unregistered" value={occupancy.data.unregisteredOnboard} tone={occupancy.data.unregisteredOnboard > 0 ? "danger" : "default"} />
            </View>
          ) : (
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No door camera counts yet today.</Text>
          )}
          <Alert tone="info">The phone cabin camera (face check at the door) runs on the website driver console. This app shows its counts.</Alert>
        </Card>
      ) : null}

      <ListRow
        label="Wait requests"
        hint={duty.pendingHaltRequests > 0 ? `${duty.pendingHaltRequests} waiting` : "Students asking the bus to wait"}
        icon={<Hand size={18} color={colors.primary} />}
        right={duty.pendingHaltRequests > 0 ? <Badge tone="amber" dot>{`${duty.pendingHaltRequests}`}</Badge> : undefined}
        onPress={() => router.push(to("late-requests"))}
      />
      <ListRow label="Add fuel bill" hint="Photo of the pump bill, next to the bus" icon={<Fuel size={18} color={colors.primary} />} onPress={() => router.push(to("fuel-bill"))} />
      <ListRow label="How it works" icon={<CircleHelp size={18} color={colors.primary} />} onPress={() => router.push(to("help"))} />

      <SosSheet open={sosOpen} onClose={() => setSosOpen(false)} tripId={trip.id} fix={fix} />
    </>
  );
}

function SharingLine({ status, allowed }: { status: ReturnType<typeof useDriverGps>["status"]; allowed: boolean }) {
  const { colors } = useTheme();
  if (!allowed) return <Alert tone="danger" title="Not sharing location">Allow location so students can see the bus.</Alert>;
  if (!status.sharing) return <Alert tone="warning" title="Location sharing is off">Pull down to retry, or end and start the trip again.</Alert>;
  const parts = [
    status.lastSentAt ? `last sent ${clock(new Date(status.lastSentAt).toISOString())}` : "waiting for the first fix",
    status.queued > 0 ? `${status.queued} saved to send` : null,
  ].filter(Boolean);
  return (
    <View style={{ gap: SPACING.xs }}>
      <View style={[styles.sharing, { backgroundColor: colors.successSoft, borderColor: colors.successBorder }]} accessibilityRole="text">
        <LocateFixed size={16} color={colors.success} />
        <Text style={[TYPE.labelStrong, { color: colors.success, flex: 1 }]}>{`Sharing location · ${parts.join(" · ")}`}</Text>
      </View>
      {status.problem ? <Alert tone="warning">{status.problem}</Alert> : null}
      {status.ignored ? <Alert tone="info">The bus GPS unit is the bus's location source right now. Your phone's position is kept as a backup.</Alert> : null}
    </View>
  );
}

/** Explains why location is needed before the system prompt, and what to do when it was refused. */
function LocationPermissionCard({ permission, onAllow }: { permission: string | null; onAllow: () => Promise<unknown> }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  if (!permission || permission === "granted-always") return null;
  const openSettings = () => void Linking.openSettings();
  if (permission === "granted-foreground") {
    return (
      <Alert tone="info" title="Tip: allow location all the time">
        {Platform.OS === "android"
          ? "Sharing keeps running with the screen off. Choose “Allow all the time” in Settings → Location so it also survives if the phone closes the app."
          : "Sharing keeps running with the screen off. Choose “Always” in Settings → Location so it also survives if iOS closes the app."}
      </Alert>
    );
  }
  return (
    <Card>
      <View style={styles.permHead}>
        <View style={[styles.permIcon, { backgroundColor: colors.brandSoft }]}>
          <ShieldAlert size={22} color={colors.primary} />
        </View>
        <Text accessibilityRole="header" style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]}>
          {permission === "services-off" ? "Location is off on this phone" : "Share the bus location"}
        </Text>
      </View>
      <Text style={[TYPE.body, { color: colors.foreground }]}>
        While your trip runs, CampusFleet Staff sends the bus position every few seconds so students see the bus on the live map and know when to walk to the stop.
      </Text>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
        Sharing starts only when you tap “Start trip” and stops when you end it. It keeps running with the screen off; Android shows a “Sharing bus location” notification meanwhile.
      </Text>
      {permission === "services-off" ? (
        <Button size="lg" block label="Open settings" onPress={openSettings} />
      ) : permission === "denied" ? (
        <>
          <Alert tone="warning">Location was refused for this app. Allow it in Settings, then come back.</Alert>
          <Button size="lg" block label="Open settings" onPress={openSettings} />
        </>
      ) : (
        <Button
          size="lg"
          block
          label="Allow location"
          icon={<LocateFixed size={20} color={colors.primaryForeground} />}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            await onAllow().finally(() => setBusy(false));
          }}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  tripHead: { flexDirection: "row", gap: SPACING.md, alignItems: "flex-start" },
  busTile: { width: 64, height: 64, borderRadius: RADII.card, alignItems: "center", justifyContent: "center" },
  stats: { flexDirection: "row", gap: SPACING.sm },
  pair: { flexDirection: "row", gap: SPACING.sm },
  stopRow: { flexDirection: "row", alignItems: "center", gap: SPACING.md, minHeight: 48, paddingHorizontal: 8, borderRadius: RADII.control },
  stopNum: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  sharing: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36, paddingHorizontal: 12, borderRadius: RADII.pill, borderWidth: 1 },
  permHead: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
  permIcon: { width: 44, height: 44, borderRadius: RADII.control, alignItems: "center", justifyContent: "center" },
});
