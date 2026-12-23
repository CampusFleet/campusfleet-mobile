import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { BusFront, Phone } from "lucide-react-native";
import { InterCampusRsvpCard } from "@/components/InterCampusRsvpCard";
import { TransitMap, type TransitMapBus, type TransitMapStop } from "@/components/TransitMap";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { to12h } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";
import type { PublicRide, PublicRsvpInvite, RideLive } from "@/lib/types";

export default function TeacherCommuteScreen() {
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [ride, setRide] = useState<PublicRide | null>(null);
  const [live, setLive] = useState<RideLive | null>(null);
  const [invites, setInvites] = useState<PublicRsvpInvite[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rideRes, liveRes, rsvpRes] = await Promise.all([
        apiFetch("/api/teacher/ride"),
        apiFetch("/api/teacher/ride/live"),
        apiFetch("/api/inter-campus/rsvp/mine").catch(() => null),
      ]);
      const rData = await rideRes.json().catch(() => ({}));
      const lData = await liveRes.json().catch(() => ({}));
      if (rideRes.ok && rData.success) setRide(rData.ride as PublicRide);
      if (liveRes.ok && lData.success) setLive(lData.live as RideLive);
      if (rsvpRes?.ok) {
        const rvData = await rsvpRes.json().catch(() => ({}));
        setInvites(rvData?.success && Array.isArray(rvData.invites) ? (rvData.invites as PublicRsvpInvite[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const myStop = ride?.stops?.find((s) => s.id === ride.myStopId) ?? null;

  const mapStops = useMemo<TransitMapStop[]>(
    () =>
      (ride?.stops ?? [])
        .filter((s) => typeof s.latitude === "number" && typeof s.longitude === "number")
        .map((s) => ({
          id: s.id,
          name: s.name,
          latitude: s.latitude!,
          longitude: s.longitude!,
          skipped: s.skipped,
          isMine: s.id === ride?.myStopId,
        })),
    [ride?.stops, ride?.myStopId]
  );

  const buses = useMemo<TransitMapBus[]>(() => {
    if (!live?.bus) return [];
    return [
      {
        id: ride?.busId ?? "teacher-bus",
        label: ride?.busNumber ? `Bus ${ride.busNumber}` : "Bus",
        latitude: live.bus.latitude,
        longitude: live.bus.longitude,
        speedKmh: live.bus.speedKmh,
        ageSeconds: live.bus.ageSeconds,
      },
    ];
  }, [live?.bus, ride?.busId, ride?.busNumber]);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.primary} />
      }
    >
      {invites.map((inv, idx) => (
        <InterCampusRsvpCard key={inv.groupRef || `${inv.title}-${idx}`} invite={inv} onUpdated={() => void load()} />
      ))}

      {loading && !ride ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : ride?.hasRide ? (
        <>
          {mapStops.length > 0 || buses.length > 0 ? (
            <View style={[styles.mapWrap, { borderColor: colors.border }]}>
              <TransitMap
                stops={mapStops}
                routeColor={ride.routeColor}
                homeCoords={ride.home ?? null}
                buses={buses}
              />
            </View>
          ) : null}

          <Card>
            <View style={styles.badgeRow}>
              <Badge tone="brand">
                {[ride.shiftName, live?.status?.replace(/_/g, " ")].filter(Boolean).join(" · ") || "Today's commute"}
              </Badge>
              {live?.bus ? <Badge tone="green" dot>GPS live</Badge> : null}
            </View>
            <Text style={[TYPE.busHero, { color: colors.foreground }]}>
              {ride.busNumber ? `Bus ${ride.busNumber}` : "Bus not assigned yet"}
            </Text>
            <Text style={[TYPE.bodyStrong, { color: colors.mutedForeground }]}>
              {ride.routeName || "Route not set"}
            </Text>
            <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground }]}>
              {[
                ride.departureTime ? `Departs ${to12h(ride.departureTime)}` : null,
                myStop?.name ? `Stop: ${myStop.name}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {live?.bus ? (
              <Text style={[TYPE.labelStrong, { color: colors.success, fontVariant: ["tabular-nums"] }]}>
                Live speed: {Math.round(live.bus.speedKmh)} km/h · Updated {live.bus.ageSeconds}s ago
              </Text>
            ) : null}
            {ride.conductor?.name ? (
              <View style={[styles.conductorBox, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Conductor</Text>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{ride.conductor.name}</Text>
                </View>
                {ride.conductor.phone ? (
                  <Button
                    variant="secondary"
                    label="Call"
                    icon={<Phone size={16} color={colors.success} />}
                    onPress={() => void Linking.openURL(`tel:${ride.conductor!.phone}`)}
                  />
                ) : null}
              </View>
            ) : null}
          </Card>
        </>
      ) : (
        <Card>
          <EmptyState
            icon={<BusFront size={26} color={colors.mutedForeground} />}
            title="No staff bus ride scheduled today"
            description="Pull down to refresh once your shift is published."
          />
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  mapWrap: { height: 240, borderRadius: RADII.card, overflow: "hidden", borderWidth: 1 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  conductorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: RADII.control,
    borderWidth: 1,
    padding: 12,
    marginTop: 4,
  },
});
