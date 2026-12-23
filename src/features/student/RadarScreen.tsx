/**
 * Student live radar (web /portal/radar and /portal/tracker): the student's own bus only (no other buses, no
 * trip ids). The map shows the route, stops, the student's stop and home, and the bus when its GPS is fresh.
 * The panel shows status, about how long to the student's stop, "Ask bus to wait" and "Call conductor".
 * Live status refreshes 12–15 s while the bus is live, 25–30 s before it starts.
 */
import { useMemo, useRef, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import * as Location from "expo-location";
import { BusFront, Hand, LocateFixed, MapPin, Phone } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Skeleton } from "@/components/ui";
import { TransitMap, type TransitMapHandle, type TransitMapStop } from "@/components/TransitMap";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { resolveRideStatus, to12h } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useAskBusToWait, useRide, useRideLive } from "@/features/shared/commute/api";
import type { Ride, RideLive } from "@/features/shared/schemas";
import { useNow } from "@/features/shared/ui";

import { STALE_SECONDS, etaToStop } from "./radar";

export function RadarScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const ride = useRide("student");
  return (
    <QueryState query={ride} skeleton={<View style={{ padding: SPACING.lg }}><Skeleton lines={2} height={200} /></View>}>
      {(r) =>
        r.hasRide ? (
          <Radar ride={r} />
        ) : (
          <View style={[styles.fill, { backgroundColor: colors.background, padding: SPACING.lg }]}>
            <Card>
              <EmptyState
                icon={<BusFront size={24} color={colors.mutedForeground} />}
                title="No bus for you today"
                description="Your bus appears here once you have a seat on today's boarding chart."
                action={<Button label="Go to My Commute" onPress={() => router.navigate(to(""))} />}
              />
            </Card>
          </View>
        )
      }
    </QueryState>
  );
}

function Radar({ ride }: { ride: Ride }) {
  const { colors } = useTheme();
  const mapRef = useRef<TransitMapHandle>(null);
  const live = useRideLive("student", ride, "radar");
  const wait = useAskBusToWait();
  const now = useNow(15_000);
  const [locError, setLocError] = useState<string | null>(null);
  const l = live.data;
  const stops = useMemo(() => [...ride.stops].sort((a, b) => a.order - b.order), [ride.stops]);
  const myStop = stops.find((s) => s.id === ride.myStopId) || null;
  const bus = l?.bus && l.bus.ageSeconds <= STALE_SECONDS ? l.bus : null;
  const status = l ? resolveRideStatus(l.status, ride, null, now) : null;
  const passed = l?.currentStopIndex ?? -1;
  const mapStops: TransitMapStop[] = stops.map((s, i) => ({
    id: s.id,
    name: s.name,
    latitude: s.latitude,
    longitude: s.longitude,
    skipped: s.skipped,
    isMine: s.id === ride.myStopId,
    passed: passed >= 0 && i < passed,
    isCurrent: i === passed,
    badgeText: s.plannedTime ? to12h(s.plannedTime) ?? undefined : undefined,
  }));
  const eta = etaToStop(l, ride);
  const canWait = Boolean(l && !l.boarded && ["SCHEDULED", "IN_PROGRESS", "DELAYED"].includes(l.status) && (!l.halt || l.halt.status === "REJECTED"));
  const haltText =
    l?.halt?.status === "PENDING" ? "Waiting for the crew to reply…" : l?.halt?.status === "APPROVED" ? "The crew will wait for you. Please hurry." : l?.halt?.status === "COMPLETED" ? "Wait request closed." : null;

  const badge = !l ? (
    <Badge>Loading</Badge>
  ) : status === "COMPLETED" ? (
    <Badge>Trip ended</Badge>
  ) : status === "CANCELLED" ? (
    <Badge tone="red">Cancelled</Badge>
  ) : bus ? (
    <Badge tone="green" dot>Live</Badge>
  ) : status === "IN_PROGRESS" ? (
    <Badge tone="amber" dot>Bus GPS offline</Badge>
  ) : (
    <Badge tone="blue">Not started</Badge>
  );

  const askToWait = async () => {
    wait.reset();
    setLocError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error("Allow location access so the crew can see where you are.");
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      wait.mutate({ latitude: p.coords.latitude, longitude: p.coords.longitude });
    } catch (e) {
      setLocError(e instanceof Error ? e.message : "Allow location access so the crew can see where you are.");
    }
  };

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <TransitMap
        ref={mapRef}
        style={styles.fill}
        stops={mapStops}
        routeColor={ride.routeColor}
        homeCoords={ride.home}
        buses={bus ? [{ id: ride.busId ?? "bus", label: ride.busNumber ? `Bus ${ride.busNumber}` : "Bus", latitude: bus.latitude, longitude: bus.longitude, speedKmh: bus.speedKmh, ageSeconds: bus.ageSeconds }] : []}
        focusFirstBus
      />
      <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <ScrollView contentContainerStyle={{ gap: SPACING.md, padding: SPACING.lg }} style={{ maxHeight: 340 }}>
          <View style={styles.head}>
            <View style={styles.flex}>
              <Text style={[TYPE.sectionTitle, { color: colors.foreground }]} numberOfLines={1}>
                {ride.busNumber ? `Bus ${ride.busNumber}` : "Your bus"}
                {ride.routeName ? ` · ${ride.routeName}` : ""}
              </Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                {ride.shiftName || "Today's ride"}
                {ride.departureTime ? ` · ${to12h(ride.departureTime)}` : ""}
              </Text>
            </View>
            {badge}
          </View>
          {l?.boarded ? (
            <Badge tone="green">On board</Badge>
          ) : eta ? (
            <Text style={[TYPE.stat, { color: colors.foreground }]} accessibilityLabel={`About ${eta.mins} minutes to your stop, ${eta.km.toFixed(1)} kilometres`}>
              About {eta.mins} min <Text style={[TYPE.body, { color: colors.mutedForeground }]}>to your stop · {eta.km.toFixed(1)} km</Text>
            </Text>
          ) : null}
          {myStop && !l?.boarded ? (
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
              Your stop: {myStop.name}
              {myStop.plannedTime ? ` · planned ${to12h(myStop.plannedTime)}` : ""}
            </Text>
          ) : null}
          <View style={styles.row}>
            <Button style={styles.flex} variant="secondary" label="Show bus" disabled={!bus} icon={<LocateFixed size={16} color={colors.foreground} />} onPress={() => mapRef.current?.focusBus()} />
            <Button
              style={styles.flex}
              variant="secondary"
              label="Show my stop"
              disabled={!myStop}
              icon={<MapPin size={16} color={colors.foreground} />}
              onPress={() => myStop && mapRef.current?.focusPoint(myStop.latitude, myStop.longitude, 16)}
            />
          </View>
          {canWait || ride.conductor?.phone ? (
            <View style={styles.row}>
              {canWait ? (
                <Button style={styles.flex} label="Ask bus to wait" loading={wait.isPending} icon={<Hand size={16} color={colors.primaryForeground} />} onPress={() => void askToWait()} />
              ) : null}
              {ride.conductor?.phone ? (
                <Button
                  style={styles.flex}
                  variant="success"
                  label="Call conductor"
                  icon={<Phone size={16} color="#ffffff" />}
                  onPress={() => void Linking.openURL(`tel:${ride.conductor!.phone}`)}
                />
              ) : null}
            </View>
          ) : null}
          {haltText ? <Alert tone={l?.halt?.status === "APPROVED" ? "success" : "info"}>{haltText}</Alert> : null}
          {l?.halt?.status === "REJECTED" ? <Alert tone="warning">The crew could not wait this time.</Alert> : null}
          {wait.isError || locError ? <Alert tone="danger">{wait.error?.message || locError}</Alert> : null}
          {live.isError && l ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Offline. Showing the last known position.</Text> : null}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: SPACING.sm },
  row: { flexDirection: "row", gap: SPACING.sm },
  panel: { borderTopLeftRadius: RADII.sheet, borderTopRightRadius: RADII.sheet, borderWidth: 1, width: "100%", maxWidth: 720, alignSelf: "center" },
});
