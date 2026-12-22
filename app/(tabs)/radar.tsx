import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { OfflineBanner } from "@/components/OfflineBanner";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { BRAND_COLOR } from "@/lib/config";
import { isCrewOrManageRole } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { readCache, writeCache } from "@/lib/offline-store";
import { isLikelyOfflineError } from "@/lib/sync";
import type { PublicRide, RideLive } from "@/lib/types";

const STATUS_LABEL: Record<RideLive["status"], { label: string; bg: string; fg: string }> = {
  IN_PROGRESS: { label: "LIVE ON ROUTE", bg: "#d1fae5", fg: "#065f46" },
  DELAYED: { label: "DELAYED", bg: "#fef3c7", fg: "#92400e" },
  SCHEDULED: { label: "SCHEDULED", bg: "#ede9fe", fg: "#5b21b6" },
  COMPLETED: { label: "TRIP ENDED", bg: "#e5e7eb", fg: "#374151" },
  CANCELLED: { label: "CANCELLED", bg: "#fee2e2", fg: "#991b1b" },
  NO_RIDE: { label: "NO RIDE", bg: "#f3f4f6", fg: "#6b7280" },
};

export default function LiveRadarScreen() {
  const { user } = useAuth();
  const { contentMaxWidth } = useResponsiveLayout();
  const [ride, setRide] = useState<PublicRide | null>(null);
  const [live, setLive] = useState<RideLive | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [haltBusy, setHaltBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const isStudent = user?.role === "student";

  const refresh = useCallback(async () => {
    if (!user?.id || !isStudent) return;
    setLoading(true);
    try {
      const [rideRes, liveRes] = await Promise.all([
        apiFetch("/api/students/ride"),
        apiFetch("/api/students/ride/live"),
      ]);
      const rData = await rideRes.json().catch(() => ({}));
      const lData = await liveRes.json().catch(() => ({}));
      if (rideRes.ok && rData.success) {
        setRide(rData.ride);
        setSavedAt(await writeCache(user.id, "ride", rData.ride));
      }
      if (liveRes.ok && lData.success) {
        setLive(lData.live);
      }
      setOffline(false);
    } catch (err) {
      if (isLikelyOfflineError(err)) setOffline(true);
    } finally {
      setLoading(false);
    }
  }, [user?.id, isStudent]);

  useEffect(() => {
    if (!user?.id || !isStudent) return;
    void readCache<PublicRide>(user.id, "ride").then((c) => {
      if (c) {
        setRide(c.data);
        setSavedAt(c.savedAt);
      }
    });
    void refresh();
    const timer = setInterval(() => void refresh(), 12_000);
    return () => clearInterval(timer);
  }, [user?.id, isStudent, refresh]);

  const askBusToWait = async () => {
    setHaltBusy(true);
    setMsg(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setMsg("Allow location permission so the driver sees where you are.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const res = await apiFetch("/api/students/ride/halt", {
        method: "POST",
        body: JSON.stringify({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not send request.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg("Sent! The crew has been asked to wait.");
      void refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not send request.");
    } finally {
      setHaltBusy(false);
    }
  };

  if (isCrewOrManageRole(user?.role)) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>Crew live tracking</Text>
        <Text style={styles.muted}>
          Open the Duty tab for your assigned trip stops, manifest, and attendance controls.
        </Text>
      </View>
    );
  }

  const badge = live ? STATUS_LABEL[live.status] : STATUS_LABEL.NO_RIDE;
  const currentIdx = live?.currentStopIndex ?? -1;

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={BRAND_COLOR} />}
    >
      <OfflineBanner offline={offline} savedAt={savedAt} onSync={() => void refresh()} syncing={loading} />

      <View style={styles.card}>
        <View style={styles.topRow}>
          <View style={[styles.pill, { backgroundColor: badge.bg }]}>
            <Text style={[styles.pillText, { color: badge.fg }]}>{badge.label}</Text>
          </View>
          {live?.delayMinutes ? (
            <Text style={styles.delayText}>+{live.delayMinutes} min late</Text>
          ) : null}
        </View>

        <Text style={styles.busTitle}>
          {ride?.busNumber ? `Bus ${ride.busNumber}` : "No active bus"}
        </Text>
        <Text style={styles.routeText}>{ride?.routeName || "Route not set"}</Text>

        {live?.bus ? (
          <View style={styles.telemetry}>
            <View style={styles.metric}>
              <Text style={styles.metricLbl}>Speed</Text>
              <Text style={styles.metricVal}>{Math.round(live.bus.speedKmh)} km/h</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLbl}>GPS updated</Text>
              <Text style={styles.metricVal}>{live.bus.ageSeconds}s ago</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLbl}>Seat</Text>
              <Text style={styles.metricVal}>{live.boarded ? live.seat || "On board" : "At check-in"}</Text>
            </View>
          </View>
        ) : (
          <Text style={styles.muted}>
            {live?.status === "IN_PROGRESS"
              ? "Waiting for a fresh GPS fix from the bus."
              : "Live speed and GPS appear once the trip starts."}
          </Text>
        )}

        {msg ? <Text style={styles.notice}>{msg}</Text> : null}

        {live && !live.boarded && (live.status === "IN_PROGRESS" || live.status === "DELAYED" || live.status === "SCHEDULED") ? (
          <Pressable disabled={haltBusy || offline} onPress={() => void askBusToWait()} style={styles.waitBtn}>
            {haltBusy ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.waitText}>
                {live.halt ? `Wait request: ${live.halt.status}` : "Ask bus to wait (I'm coming)"}
              </Text>
            )}
          </Pressable>
        ) : null}
      </View>

      {ride?.stops?.length ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Live route timeline</Text>
          <View style={styles.timeline}>
            {ride.stops.map((stop, idx) => {
              const passed = currentIdx >= 0 && idx < currentIdx;
              const isHere = currentIdx >= 0 && idx === currentIdx;
              const isMine = stop.id === ride.myStopId;
              return (
                <View key={stop.id} style={styles.stopRow}>
                  <View style={styles.rail}>
                    <View
                      style={[
                        styles.dot,
                        passed && styles.dotPassed,
                        isHere && styles.dotLive,
                        isMine && !isHere && styles.dotMine,
                      ]}
                    />
                    {idx < ride.stops.length - 1 ? (
                      <View style={[styles.line, passed && styles.linePassed]} />
                    ) : null}
                  </View>
                  <View style={[styles.stopCopy, isMine && styles.stopMineBox]}>
                    <Text style={[styles.stopName, stop.skipped && styles.skipped, isHere && styles.stopLiveText]}>
                      {stop.name}
                      {isHere ? " · Bus here" : isMine ? " · Your stop" : ""}
                    </Text>
                    <Text style={styles.stopTime}>
                      {stop.plannedTime || "Time not set"}
                      {stop.skipped ? " · May skip" : ""}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 28, gap: 8 },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: "#111827" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  pillText: { fontSize: 11, fontWeight: "800", letterSpacing: 0.4 },
  delayText: { fontSize: 12, fontWeight: "700", color: "#b45309" },
  busTitle: { fontSize: 28, fontWeight: "900", color: "#111827" },
  routeText: { fontSize: 15, fontWeight: "600", color: "#374151" },
  muted: { fontSize: 13, color: "#6b7280", lineHeight: 19, textAlign: "left" },
  telemetry: { flexDirection: "row", gap: 8, marginTop: 4 },
  metric: { flex: 1, backgroundColor: "#f9fafb", borderRadius: 12, padding: 10, borderWidth: 1, borderColor: "#f3f4f6" },
  metricLbl: { fontSize: 11, color: "#6b7280", fontWeight: "600" },
  metricVal: { fontSize: 15, color: "#111827", fontWeight: "800", marginTop: 2 },
  notice: { fontSize: 13, fontWeight: "600", color: BRAND_COLOR },
  waitBtn: { backgroundColor: BRAND_COLOR, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 4 },
  waitText: { color: "#ffffff", fontWeight: "700", fontSize: 14 },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
  timeline: { marginTop: 4 },
  stopRow: { flexDirection: "row", gap: 12, minHeight: 52 },
  rail: { width: 18, alignItems: "center" },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: "#d1d5db", marginTop: 4 },
  dotPassed: { backgroundColor: "#10b981" },
  dotLive: { width: 16, height: 16, borderRadius: 8, backgroundColor: BRAND_COLOR, borderWidth: 3, borderColor: "#ddd6fe" },
  dotMine: { backgroundColor: "#f59e0b" },
  line: { flex: 1, width: 2, backgroundColor: "#e5e7eb", marginVertical: 2 },
  linePassed: { backgroundColor: "#10b981" },
  stopCopy: { flex: 1, paddingBottom: 12, paddingHorizontal: 8, paddingTop: 1, borderRadius: 10 },
  stopMineBox: { backgroundColor: "#fffbeb" },
  stopName: { fontSize: 14, fontWeight: "600", color: "#111827" },
  stopLiveText: { color: BRAND_COLOR, fontWeight: "800" },
  skipped: { textDecorationLine: "line-through", color: "#9ca3af" },
  stopTime: { fontSize: 12, color: "#6b7280", marginTop: 1 },
});
