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
import { useRouter } from "expo-router";
import { CrewDutyView } from "@/components/CrewDutyView";
import { InterCampusRsvpCard } from "@/components/InterCampusRsvpCard";
import { OfflineBanner } from "@/components/OfflineBanner";
import { RollCallCard } from "@/components/RollCallCard";
import { TeacherHomeView } from "@/components/TeacherHomeView";
import DeveloperErrorsScreen from "@/app/developer-errors";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { BRAND_COLOR } from "@/lib/config";
import { describeBoardingMethods, isCrewOrManageRole, isTeacherRole } from "@/lib/format";
import { readCache, writeCache } from "@/lib/offline-store";
import { isLikelyOfflineError } from "@/lib/sync";
import { useResponsiveLayout } from "@/lib/layout";
import type { BoardingSettings, PublicRide, PublicRsvpInvite, StudentRollCallView } from "@/lib/types";

export default function HomeScreen() {
  const { user } = useAuth();
  if (!user) return null;
  if (isCrewOrManageRole(user.role)) {
    return <CrewDutyView user={user} />;
  }
  if (isTeacherRole(user.role)) {
    return <TeacherHomeView userId={user.id} />;
  }
  if (user.role === "developer") {
    return <DeveloperErrorsScreen />;
  }
  if (user.role === "super_admin" || user.role === "transport_engineer") {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.card}>
          <Text style={styles.kicker}>{user.role.replace(/_/g, " ").toUpperCase()}</Text>
          <Text style={styles.heading}>Welcome, {user.fullName}</Text>
          <Text style={styles.muted}>
            {user.role === "super_admin"
              ? "Heavy multi-campus setup, corridor editing, and inter-campus trip scheduling run on CampusFleet Desktop. Use Alerts and Chat here for instant updates."
              : "Hardware calibration, ESP32/RFID provisioning, and camera channel settings run on CampusFleet Desktop. Use Alerts and Chat here for instant updates."}
          </Text>
        </View>
      </ScrollView>
    );
  }
  return <StudentHomeView userId={user.id} />;
}

function StudentHomeView({ userId }: { userId: string }) {
  const router = useRouter();
  const { isTablet, contentMaxWidth } = useResponsiveLayout();
  const [ride, setRide] = useState<PublicRide | null>(null);
  const [settings, setSettings] = useState<BoardingSettings | null>(null);
  const [rollCall, setRollCall] = useState<StudentRollCallView | null>(null);
  const [invites, setInvites] = useState<PublicRsvpInvite[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hydrate = useCallback(async () => {
    const [cachedRide, cachedSettings] = await Promise.all([
      readCache<PublicRide>(userId, "ride"),
      readCache<BoardingSettings>(userId, "boarding-settings"),
    ]);
    if (cachedRide) {
      setRide(cachedRide.data);
      setSavedAt(cachedRide.savedAt);
    }
    if (cachedSettings) setSettings(cachedSettings.data);
  }, [userId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rideRes, settingsRes, rollRes, rsvpRes] = await Promise.all([
        apiFetch("/api/students/ride"),
        apiFetch("/api/fleet/settings").catch(() => null),
        apiFetch("/api/students/roll-call/active").catch(() => null),
        apiFetch("/api/inter-campus/rsvp/mine").catch(() => null),
      ]);
      const data = await rideRes.json().catch(() => ({}));
      if (!rideRes.ok || !data.success) {
        throw new Error(data.error || "Could not load your ride.");
      }
      const nextRide = data.ride as PublicRide;
      setRide(nextRide);
      setOffline(false);
      const ts = await writeCache(userId, "ride", nextRide);
      setSavedAt(ts);

      if (settingsRes?.ok) {
        const sData = await settingsRes.json().catch(() => ({}));
        if (sData?.settings?.validationLocks) {
          const nextSettings: BoardingSettings = {
            validationLocks: sData.settings.validationLocks,
            attendanceMode: sData.settings.attendanceMode,
          };
          setSettings(nextSettings);
          await writeCache(userId, "boarding-settings", nextSettings);
        }
      }

      if (rollRes?.ok) {
        const rcData = await rollRes.json().catch(() => ({}));
        setRollCall(rcData?.success && rcData.active ? (rcData.active as StudentRollCallView) : null);
      }

      if (rsvpRes?.ok) {
        const rvData = await rsvpRes.json().catch(() => ({}));
        setInvites(rvData?.success && Array.isArray(rvData.invites) ? (rvData.invites as PublicRsvpInvite[]) : []);
      }
    } catch (err) {
      if (isLikelyOfflineError(err)) {
        setOffline(true);
      } else {
        setError(err instanceof Error ? err.message : "Could not load your ride.");
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void hydrate().then(() => load());
  }, [hydrate, load]);

  const myStop = ride?.stops.find((s) => s.id === ride.myStopId) ?? null;
  const boardingMethods = describeBoardingMethods(settings?.validationLocks);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={BRAND_COLOR} />}
    >
      <OfflineBanner offline={offline} savedAt={savedAt} onSync={() => void load()} syncing={loading} />

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {rollCall ? <RollCallCard active={rollCall} onUpdated={() => void load()} /> : null}

      {invites.map((inv, idx) => (
        <InterCampusRsvpCard key={inv.groupRef || `${inv.title}-${idx}`} invite={inv} onUpdated={() => void load()} />
      ))}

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
        <View style={[styles.responsiveGrid, isTablet && styles.responsiveGridWide]}>
          <View style={[styles.card, isTablet && styles.primaryPane]}>
            <Text style={styles.kicker}>
              {[ride.shiftName, ride.tripDate].filter(Boolean).join(" · ") || "Next ride"}
            </Text>
            <Text style={styles.busTitle}>
              {ride.busNumber ? `Bus ${ride.busNumber}` : "Bus not assigned yet"}
            </Text>
            <Text style={styles.routeText}>{ride.routeName || "Route not set"}</Text>
            {ride.registrationNo ? (
              <Text style={styles.muted}>
                {[ride.busModel, ride.registrationNo].filter(Boolean).join(" · ")}
              </Text>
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
              {ride.myStopLandmark ? <Text style={styles.muted}>{ride.myStopLandmark}</Text> : null}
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
              onPress={() => router.push("/(tabs)/pass")}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Open boarding pass</Text>
            </Pressable>

            <View style={styles.quickRow}>
              <Pressable onPress={() => router.push("/(tabs)/radar")} style={styles.quickBtn}>
                <Text style={styles.quickText}>Live radar</Text>
              </Pressable>
              <Pressable onPress={() => router.push("/leave-early")} style={styles.quickBtn}>
                <Text style={styles.quickText}>Leave early</Text>
              </Pressable>
              <Pressable onPress={() => router.push("/wallet")} style={styles.quickBtn}>
                <Text style={styles.quickText}>Pass &amp; wallet</Text>
              </Pressable>
            </View>
          </View>

          {(boardingMethods.length > 0 || ride.stops.length > 0) ? (
            <View style={[styles.sideStack, isTablet && styles.sidePane]}>
              {boardingMethods.length > 0 ? (
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>How to board</Text>
                  {boardingMethods.map((m) => (
                    <Text key={m} style={styles.muted}>
                      • {m}
                    </Text>
                  ))}
                </View>
              ) : null}

              {ride.stops.length > 0 ? (
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Stops on your route</Text>
                  <View style={styles.stopList}>
                    {ride.stops.map((stop, idx) => {
                      const isMine = stop.id === ride.myStopId;
                      return (
                        <View key={stop.id} style={[styles.routeStopRow, isMine && styles.routeStopMine]}>
                          <Text style={styles.stopIdx}>{stop.order ?? idx + 1}</Text>
                          <Text style={[styles.routeStopName, isMine && styles.routeStopNameMine, stop.skipped && styles.stopSkipped]}>
                            {stop.name}
                            {isMine ? " (You)" : ""}
                          </Text>
                          <Text style={styles.stopTime}>{stop.plannedTime || "—"}</Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.heading}>No ride scheduled right now</Text>
          <Text style={styles.muted}>
            Pull down to refresh once your next shift is published.
          </Text>
          <View style={styles.quickRow}>
            <Pressable onPress={() => router.push("/(tabs)/pass")} style={styles.quickBtn}>
              <Text style={styles.quickText}>Boarding pass</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/leave-early")} style={styles.quickBtn}>
              <Text style={styles.quickText}>Leave early</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/wallet")} style={styles.quickBtn}>
              <Text style={styles.quickText}>Pass &amp; wallet</Text>
            </Pressable>
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  responsiveGrid: { gap: 12 },
  responsiveGridWide: { flexDirection: "row", alignItems: "flex-start" },
  primaryPane: { flex: 1 },
  sideStack: { gap: 12 },
  sidePane: { flex: 1 },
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
  sectionTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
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
  quickRow: { flexDirection: "row", gap: 8, marginTop: 2 },
  quickBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#ddd6fe",
    backgroundColor: "#faf5ff",
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  quickText: { color: BRAND_COLOR, fontSize: 12, fontWeight: "700" },
  stopList: { gap: 6 },
  routeStopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  routeStopMine: { backgroundColor: "#f5f3ff" },
  stopIdx: { width: 22, fontSize: 12, fontWeight: "700", color: "#6b7280" },
  routeStopName: { flex: 1, fontSize: 13, color: "#374151" },
  routeStopNameMine: { fontWeight: "700", color: BRAND_COLOR },
  stopSkipped: { textDecorationLine: "line-through", color: "#9ca3af" },
  stopTime: { fontSize: 12, fontWeight: "700", color: "#111827" },
  errorBox: { backgroundColor: "#fef2f2", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#fecaca" },
  errorText: { color: "#b91c1c", fontSize: 13 },
});
