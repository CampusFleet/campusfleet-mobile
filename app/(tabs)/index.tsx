import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { apiFetch } from "@/lib/auth";
import { API_BASE_URL, BRAND_COLOR } from "@/lib/config";
import { useAuth } from "@/lib/auth-context";

interface RideStop {
  id: string;
  name: string;
  plannedTime: string | null;
}

interface PublicRide {
  hasRide: boolean;
  busNumber: string | null;
  busModel: string | null;
  registrationNo: string | null;
  shiftName: string | null;
  tripDate: string | null;
  departureTime: string | null;
  arrivalTime: string | null;
  routeName: string | null;
  myStopId: string | null;
  stops: RideStop[];
  conductor: { name: string | null; phone: string | null } | null;
  reservationStatus?: string | null;
  interCampusNotice?: {
    title: string;
    originCampusName: string | null;
    destinationCampusName: string | null;
  } | null;
}

export default function HomeScreen() {
  const { user } = useAuth();
  const [ride, setRide] = useState<PublicRide | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isStudent = user?.role === "student";

  const load = useCallback(async () => {
    if (!isStudent) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/students/ride");
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not load your ride.");
      setRide(data.ride as PublicRide);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [isStudent]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isStudent) {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.card}>
          <Text style={styles.kicker}>{user?.role.replace(/_/g, " ").toUpperCase()}</Text>
          <Text style={styles.heading}>Welcome, {user?.fullName}</Text>
          <Text style={styles.muted}>
            Native crew and manager consoles are coming next. Use the web console for live dispatch,
            duty controls, and fleet management today.
          </Text>
          <Pressable
            onPress={() => void Linking.openURL(API_BASE_URL)}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Open CampusFleet Web</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  const myStop = ride?.stops.find((s) => s.id === ride.myStopId) ?? null;

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={BRAND_COLOR} />}
    >
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {ride?.interCampusNotice ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>{ride.interCampusNotice.title}</Text>
          <Text style={styles.noticeBody}>
            {[ride.interCampusNotice.originCampusName, ride.interCampusNotice.destinationCampusName]
              .filter(Boolean)
              .join(" → ")}
          </Text>
        </View>
      ) : null}

      {loading && !ride ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : ride?.hasRide ? (
        <View style={styles.card}>
          <Text style={styles.kicker}>
            {[ride.shiftName, ride.tripDate].filter(Boolean).join(" · ") || "Next ride"}
          </Text>
          <Text style={styles.busTitle}>
            {ride.busNumber ? `Bus ${ride.busNumber}` : "Bus not assigned yet"}
          </Text>
          <Text style={styles.routeText}>{ride.routeName || "Route not set"}</Text>
          {ride.registrationNo ? (
            <Text style={styles.muted}>{[ride.busModel, ride.registrationNo].filter(Boolean).join(" · ")}</Text>
          ) : null}

          <View style={styles.grid}>
            <View style={styles.cell}>
              <Text style={styles.cellLabel}>Departs</Text>
              <Text style={styles.cellValue}>{ride.departureTime || "Not set"}</Text>
            </View>
            <View style={styles.cell}>
              <Text style={styles.cellLabel}>At your stop</Text>
              <Text style={styles.cellValue}>{myStop?.plannedTime || "Not set"}</Text>
            </View>
          </View>

          <View style={styles.infoBox}>
            <Text style={styles.cellLabel}>Pickup stop</Text>
            <Text style={styles.stopName}>{myStop?.name || "Not set"}</Text>
          </View>

          {ride.conductor?.name ? (
            <View style={styles.infoBox}>
              <Text style={styles.cellLabel}>Conductor</Text>
              <Text style={styles.stopName}>{ride.conductor.name}</Text>
              {ride.conductor.phone ? (
                <Pressable onPress={() => void Linking.openURL(`tel:${ride.conductor!.phone}`)}>
                  <Text style={styles.callLink}>{ride.conductor.phone}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <Pressable
            onPress={() => void Linking.openURL(`${API_BASE_URL}/portal/qr`)}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Open boarding pass</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.heading}>No ride scheduled right now</Text>
          <Text style={styles.muted}>
            Pull down to refresh once your next shift is published.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  noticeCard: {
    backgroundColor: "#ede9fe",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#ddd6fe",
  },
  noticeTitle: { fontSize: 14, fontWeight: "700", color: BRAND_COLOR },
  noticeBody: { fontSize: 13, color: "#4c1d95", marginTop: 2 },
  kicker: { fontSize: 12, fontWeight: "700", color: BRAND_COLOR, letterSpacing: 0.4 },
  heading: { fontSize: 20, fontWeight: "800", color: "#111827" },
  busTitle: { fontSize: 30, fontWeight: "900", color: "#111827" },
  routeText: { fontSize: 15, fontWeight: "600", color: "#374151" },
  muted: { fontSize: 13, color: "#6b7280", lineHeight: 19 },
  grid: { flexDirection: "row", gap: 10, marginTop: 4 },
  cell: {
    flex: 1,
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#f3f4f6",
  },
  infoBox: {
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#f3f4f6",
  },
  cellLabel: { fontSize: 12, color: "#6b7280", fontWeight: "600" },
  cellValue: { fontSize: 18, color: "#111827", fontWeight: "800", marginTop: 2 },
  stopName: { fontSize: 15, color: "#111827", fontWeight: "700", marginTop: 2 },
  callLink: { color: BRAND_COLOR, fontSize: 14, fontWeight: "600", marginTop: 4 },
  button: {
    backgroundColor: BRAND_COLOR,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 6,
  },
  buttonText: { color: "#ffffff", fontWeight: "700", fontSize: 15 },
  errorBox: { backgroundColor: "#fef2f2", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#fecaca" },
  errorText: { color: "#b91c1c", fontSize: 13 },
});
