import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";
import type { DutyTrip } from "@/lib/types";

interface BusGps {
  latitude?: number;
  longitude?: number;
  speedKmh?: number;
  ageSeconds?: number;
  isStale?: boolean;
}

export default function ManagerFleetScreen() {
  const { contentMaxWidth } = useResponsiveLayout();
  const [trips, setTrips] = useState<DutyTrip[]>([]);
  const [gpsByBus, setGpsByBus] = useState<Record<number, BusGps | null>>({});
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/crew/duty");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setTrips(Array.isArray(data.trips) ? (data.trips as DutyTrip[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const checkGps = async (busId: number) => {
    try {
      const res = await apiFetch(`/api/telematics/live?busId=${encodeURIComponent(String(busId))}`);
      const data = await res.json().catch(() => ({}));
      setGpsByBus((prev) => ({
        ...prev,
        [busId]: res.ok && data.success ? (data.liveLocation ?? null) : null,
      }));
    } catch {
      setGpsByBus((prev) => ({ ...prev, [busId]: null }));
    }
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={BRAND_COLOR} />}
    >
      {loading && !trips.length ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : !trips.length ? (
        <View style={styles.card}>
          <Text style={styles.title}>No trips scheduled today</Text>
          <Text style={styles.muted}>Pull down to refresh once daily dispatch runs.</Text>
        </View>
      ) : (
        trips.map((t) => {
          const gps = gpsByBus[t.bus.id];
          return (
            <View key={t.id} style={styles.card}>
              <View style={styles.topRow}>
                <Text style={styles.title}>
                  Bus {t.bus.busNumber} · {t.shift?.name || "Run"}
                </Text>
                <Text
                  style={[
                    styles.badge,
                    t.status === "IN_PROGRESS" && styles.liveBadge,
                    t.status === "COMPLETED" && styles.doneBadge,
                  ]}
                >
                  {t.status}
                </Text>
              </View>
              <Text style={styles.route}>{t.route?.name || "Route not set"}</Text>
              <Text style={styles.muted}>
                {[
                  t.bus.registrationNo,
                  t.driverName ? `Driver: ${t.driverName}` : null,
                  t.conductorName ? `Conductor: ${t.conductorName}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {gps !== undefined ? (
                <Text style={styles.gpsLine}>
                  {gps
                    ? `${gps.isStale ? "Stale" : "Live"} · ${Math.round(gps.speedKmh ?? 0)} km/h · ${gps.ageSeconds ?? 0}s ago`
                    : "No recent GPS fix."}
                </Text>
              ) : null}
              <Pressable onPress={() => void checkGps(t.bus.id)} style={styles.btn}>
                <Text style={styles.btnText}>Check live GPS</Text>
              </Pressable>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 15,
    gap: 6,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: "800", color: "#111827" },
  route: { fontSize: 14, fontWeight: "600", color: "#374151" },
  muted: { fontSize: 12, color: "#6b7280" },
  gpsLine: { fontSize: 12, fontWeight: "700", color: "#059669" },
  badge: { fontSize: 10, fontWeight: "800", backgroundColor: "#ede9fe", color: BRAND_COLOR, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  liveBadge: { backgroundColor: "#d1fae5", color: "#065f46" },
  doneBadge: { backgroundColor: "#e5e7eb", color: "#374151" },
  btn: {
    borderWidth: 1,
    borderColor: "#ddd6fe",
    backgroundColor: "#faf5ff",
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
    marginTop: 4,
  },
  btnText: { color: BRAND_COLOR, fontSize: 13, fontWeight: "700" },
});
