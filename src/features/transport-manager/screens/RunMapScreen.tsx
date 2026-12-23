/**
 * /transport-manager/map?tripId=: one run, live (web CrewLiveMap opened from Live fleet). Route, bus position,
 * wait-for-me pins and per-stop rider counts, with links to the run's seat map and passengers, pass scanner,
 * wait requests and bus monitor. Polls /api/crew/duty every 8 s (managers may open any run).
 */
import { useMemo, useRef } from "react";
import { Stack, router } from "expo-router";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { Armchair, BusFront, Hand, QrCode, Route as RouteIcon, Video } from "lucide-react-native";
import { Alert, Badge, Button, Card, IconButton, QueryState, Screen, SectionTitle, Skeleton } from "@/components/ui";
import { RADII } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useRunDuty } from "../api";
import { FleetMap } from "../components/FleetMap";
import type { FleetMapHandle } from "../components/fleet-map-shared";
import { BadgeRow, Body, Muted } from "../components/kit";
import { RunPicker } from "../components/RunPicker";
import { busLabel, freshnessLabel, freshnessTone, gpsFreshness, runStatusLabel, runStatusTone } from "../format";
import type { CrewDuty } from "../schemas";
import { stopCounts } from "../logic";


export function RunMapScreen({ tripId }: { tripId?: string }) {
  const q = useRunDuty(tripId ?? null);
  if (!tripId) {
    return (
      <Screen>
        <RunPicker purpose="live map" />
      </Screen>
    );
  }
  return (
    <Screen onRefresh={() => q.refetch()}>
      <QueryState query={q} skeleton={<Skeleton lines={3} height={140} />}>
        {(duty) => (duty.trip?.id === tripId ? <RunBody duty={duty} /> : <Alert tone="warning" title="Run not found">This run is not on today's list. Pick another run from Live fleet.</Alert>)}
      </QueryState>
    </Screen>
  );
}

function RunBody({ duty }: { duty: CrewDuty }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const { height } = useWindowDimensions();
  const map = useRef<FleetMapHandle>(null);
  const trip = duty.trip!;
  const stops = useMemo(() => [...(trip.route?.stops ?? [])].sort((a, b) => a.order - b.order), [trip.route]);
  const counts = useMemo(() => stopCounts(duty.manifest), [duty.manifest]);
  const bus = duty.busLocation;
  const fresh = bus ? gpsFreshness(bus.ageSeconds) : "offline";
  const boarded = duty.manifest.filter((p) => p.status === "BOARDED" || p.status === "ALIGHTED").length;
  const pendingHalts = duty.haltRequests.filter((h) => h.status === "PENDING").length;
  const title = `${busLabel(trip.bus.busNumber)}${trip.shift ? ` · ${trip.shift.name}` : ""}`;
  const q = { tripId: trip.id };

  return (
    <>
      <Stack.Screen options={{ title }} />
      <BadgeRow>
        <Badge tone={runStatusTone(trip.status)} dot={trip.status === "IN_PROGRESS"}>{runStatusLabel(trip.status)}</Badge>
        <Badge tone={freshnessTone(fresh)} dot={fresh === "live"}>{bus ? freshnessLabel(bus.ageSeconds) : "No GPS"}</Badge>
        <Badge>{`${boarded}/${duty.manifest.length} on board`}</Badge>
        {trip.manifestLocked ? <Badge tone="blue">Chart locked</Badge> : null}
      </BadgeRow>
      <Body>{[trip.shift?.startTime?.slice(0, 5), trip.route?.name].filter(Boolean).join(" · ") || "Route not set"}</Body>
      <Muted>{`Driver: ${trip.driverName || "Not set"} · Conductor: ${trip.conductorName || "Not set"}`}</Muted>
      {duty.pastStopAlerts.length > 0 ? (
        <Alert tone="warning" title="Still on the bus past their stop">
          {duty.pastStopAlerts.map((a) => `${a.fullName} (stop ${a.expectedStopName}, now ${a.currentStopName})`).join("; ")}
        </Alert>
      ) : null}
      <View style={[styles.map, { height: Math.max(260, Math.round(height * 0.42)), borderColor: colors.border }]}>
        <FleetMap
          ref={map}
          accessibilityLabel={`Map of ${title}${trip.route ? ` on ${trip.route.name}` : ""}. The stop list below has the same data.`}
          buses={bus ? [{ id: trip.bus.id, label: busLabel(trip.bus.busNumber), latitude: bus.latitude, longitude: bus.longitude, freshness: fresh }] : []}
          stops={stops.map((s, i) => {
            const c = counts.get(s.stopId);
            return {
              id: s.stopId,
              name: s.name,
              latitude: s.latitude,
              longitude: s.longitude,
              current: trip.status === "IN_PROGRESS" && i === trip.currentStopIndex,
              passed: trip.status === "IN_PROGRESS" && i < trip.currentStopIndex,
              badge: c?.waiting ? `${c.waiting} to board` : undefined,
            };
          })}
          pins={duty.haltRequests.filter((h) => h.status === "PENDING" || h.status === "APPROVED").map((h) => ({ id: h.studentId, label: h.studentName, latitude: h.latitude, longitude: h.longitude }))}
        />
        <View style={styles.mapButtons}>
          <IconButton label="Show bus" disabled={!bus} icon={<BusFront size={20} color={colors.foreground} />} onPress={() => bus && map.current?.focus(bus.latitude, bus.longitude)} />
          <IconButton label="Whole route" icon={<RouteIcon size={20} color={colors.foreground} />} onPress={() => map.current?.fitAll()} />
        </View>
      </View>

      <View style={styles.grid}>
        <Button style={styles.cell} variant="secondary" label="Seats & passengers" icon={<Armchair size={16} color={colors.primary} />} onPress={() => router.push(to("seat-map", q))} />
        <Button style={styles.cell} variant="secondary" label="Scan passes" icon={<QrCode size={16} color={colors.primary} />} onPress={() => router.push(to("scanner", q))} />
        <Button
          style={styles.cell}
          variant="secondary"
          label={`Wait requests${pendingHalts ? ` (${pendingHalts})` : ""}`}
          icon={<Hand size={16} color={colors.primary} />}
          onPress={() => router.push(to("late-requests", q))}
        />
        <Button style={styles.cell} variant="secondary" label="Bus monitor" icon={<Video size={16} color={colors.primary} />} onPress={() => router.push(to(`buses/${trip.bus.id}`))} />
      </View>

      <Card>
        <SectionTitle>Stops</SectionTitle>
        {stops.length === 0 ? <Muted>This run has no stops on record.</Muted> : null}
        {stops.map((s, i) => {
          const c = counts.get(s.stopId) || { waiting: 0, onBoard: 0 };
          const next = trip.status === "IN_PROGRESS" && i === trip.currentStopIndex;
          const passed = trip.status === "IN_PROGRESS" && i < trip.currentStopIndex;
          return (
            <View key={s.stopId} style={[styles.stop, { borderColor: colors.border }]}>
              <Body strong>{`${i + 1}.`}</Body>
              <View style={{ flex: 1, gap: 2 }}>
                <Body numberOfLines={2}>{s.name}</Body>
                <BadgeRow>
                  {next ? <Badge tone="green">Next</Badge> : null}
                  {passed ? <Badge>Passed</Badge> : null}
                  {s.skipped ? <Badge tone="amber">Skipped</Badge> : null}
                  {c.waiting > 0 ? <Badge tone="amber">{`${c.waiting} to board`}</Badge> : null}
                  {c.onBoard > 0 ? <Badge tone="green">{`${c.onBoard} on`}</Badge> : null}
                </BadgeRow>
              </View>
            </View>
          );
        })}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  map: { borderRadius: RADII.card, overflow: "hidden", borderWidth: 1 },
  mapButtons: { position: "absolute", right: 10, top: 10, gap: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cell: { flexGrow: 1, flexBasis: "45%" },
  stop: { flexDirection: "row", gap: 8, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
});
