/**
 * One run's live map (web: CrewLiveMap opened from Live fleet): route with its stops, the bus's last GPS fix,
 * rider counts and the riders. Data /api/crew/duty?tripId= every 8 s.
 */
import { Stack, useIsFocused } from "expo-router";
import { Text, View } from "react-native";
import { TransitMap } from "@/components/TransitMap";
import { Badge, Card, QueryState, Screen, Skeleton, Stat } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useRunDuty } from "../api";
import { RidersView } from "../components/Riders";
import { formatTime, freshnessLabel, gpsFreshness, runStatusLabel, runStatusTone } from "../lib/format";

export function LiveRunScreen({ tripId }: { tripId: string }) {
  const { colors } = useTheme();
  const q = useRunDuty(tripId, useIsFocused());
  return (
    <Screen onRefresh={() => q.refetch()}>
      <QueryState query={q} skeleton={<Skeleton lines={3} height={160} />}>
        {(d) => {
          const trip = d.trip;
          if (!trip) return <Text style={[TYPE.body, { color: colors.mutedForeground }]}>This run is not on today's plan any more.</Text>;
          const manifest = d.manifest || [];
          const boarded = manifest.filter((p) => ["BOARDED", "ALIGHTED", "COMPLETED"].includes(p.status)).length;
          const absent = manifest.filter((p) => p.status === "ABSENT" || p.status === "NO_SHOW").length;
          const stops = (trip.route?.stops || []).map((s, i) => ({
            id: s.stopId,
            name: s.name,
            latitude: s.latitude,
            longitude: s.longitude,
            skipped: s.skipped,
            passed: trip.status === "IN_PROGRESS" && i < trip.currentStopIndex,
            isCurrent: trip.status === "IN_PROGRESS" && i === trip.currentStopIndex,
            badgeText: String(i + 1),
          }));
          const loc = d.busLocation;
          return (
            <>
              <Stack.Screen options={{ title: `Bus ${trip.bus?.busNumber ?? ""}` }} />
              <Card>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]}>{trip.route?.name || "Route not set"}</Text>
                  <Badge tone={runStatusTone(trip.status)}>{runStatusLabel(trip.status)}</Badge>
                </View>
                <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                  {[trip.shift?.name, trip.shift?.startTime ? formatTime(trip.shift.startTime) : null].filter(Boolean).join(" · ") || "Shift not set"}
                </Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                  Driver: {trip.driverName || "Not set"} · Conductor: {trip.conductorName || "Not set"}
                </Text>
                <Badge tone={loc ? (gpsFreshness(loc.ageSeconds) === "live" ? "green" : "amber") : "red"} dot={Boolean(loc)}>
                  {loc ? freshnessLabel(loc.ageSeconds) : "No GPS in the last 3 minutes"}
                </Badge>
              </Card>
              <View style={{ height: 300, borderRadius: RADII.card, overflow: "hidden", borderWidth: 1, borderColor: colors.border }}>
                <TransitMap
                  stops={stops}
                  buses={loc ? [{ id: trip.bus?.id ?? 0, label: `Bus ${trip.bus?.busNumber ?? ""}`, latitude: loc.latitude, longitude: loc.longitude, ageSeconds: loc.ageSeconds }] : []}
                  focusFirstBus={Boolean(loc)}
                />
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Stat label="Riders" value={manifest.length} />
                <Stat label="Boarded" value={boarded} tone="success" />
                <Stat label="Absent" value={absent} tone={absent ? "warning" : "default"} />
              </View>
              {d.pendingHaltRequests > 0 ? (
                <Badge tone="amber">{`${d.pendingHaltRequests} "wait for me" request${d.pendingHaltRequests === 1 ? "" : "s"}`}</Badge>
              ) : null}
              <RidersView riders={manifest} trip={trip} />
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}
