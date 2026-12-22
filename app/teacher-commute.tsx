import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { InterCampusRsvpCard } from "@/components/InterCampusRsvpCard";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";
import type { PublicRide, PublicRsvpInvite, RideLive } from "@/lib/types";

export default function TeacherCommuteScreen() {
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

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={BRAND_COLOR} />}
    >
      {invites.map((inv, idx) => (
        <InterCampusRsvpCard key={inv.groupRef || `${inv.title}-${idx}`} invite={inv} onUpdated={() => void load()} />
      ))}

      {loading && !ride ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : ride?.hasRide ? (
        <View style={styles.card}>
          <Text style={styles.kicker}>
            {[ride.shiftName, live?.status].filter(Boolean).join(" · ") || "Today's commute"}
          </Text>
          <Text style={styles.busTitle}>
            {ride.busNumber ? `Bus ${ride.busNumber}` : "Bus not assigned yet"}
          </Text>
          <Text style={styles.route}>{ride.routeName || "Route not set"}</Text>
          <Text style={styles.muted}>
            {[ride.departureTime ? `Departs ${ride.departureTime}` : null, myStop?.name ? `Stop: ${myStop.name}` : null]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {live?.bus ? (
            <Text style={styles.liveNote}>
              Live speed: {Math.round(live.bus.speedKmh)} km/h · Updated {live.bus.ageSeconds}s ago
            </Text>
          ) : null}
          {ride.conductor?.name ? (
            <View style={styles.conductorBox}>
              <Text style={styles.label}>Conductor</Text>
              <Text style={styles.name}>{ride.conductor.name}</Text>
              {ride.conductor.phone ? (
                <Pressable onPress={() => void Linking.openURL(`tel:${ride.conductor!.phone}`)}>
                  <Text style={styles.phone}>{ride.conductor.phone}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.title}>No staff bus ride scheduled today</Text>
          <Text style={styles.muted}>Pull down to refresh once your shift is published.</Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    gap: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  kicker: { fontSize: 11, fontWeight: "800", color: BRAND_COLOR, letterSpacing: 0.5 },
  busTitle: { fontSize: 28, fontWeight: "900", color: "#111827" },
  route: { fontSize: 15, fontWeight: "600", color: "#374151" },
  title: { fontSize: 18, fontWeight: "800", color: "#111827" },
  muted: { fontSize: 13, color: "#6b7280", lineHeight: 19 },
  liveNote: { fontSize: 13, fontWeight: "700", color: "#059669" },
  conductorBox: { backgroundColor: "#f9fafb", borderRadius: 12, padding: 12, marginTop: 4, gap: 2 },
  label: { fontSize: 11, color: "#6b7280", fontWeight: "700" },
  name: { fontSize: 15, color: "#111827", fontWeight: "700" },
  phone: { fontSize: 14, color: BRAND_COLOR, fontWeight: "700", marginTop: 2 },
});
