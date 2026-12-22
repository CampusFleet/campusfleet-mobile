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
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";

interface SeatAlertItem {
  id: string;
  busNumber: number | null;
  registrationNo: string | null;
  routeName: string | null;
  shiftName: string | null;
  channel: string;
  alertKind: string;
  seats: string[];
  peopleCount: number | null;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED" | string;
  detectedAt: string;
}

interface SecurityIncidentItem {
  id: string;
  busId?: number;
  busNumber?: number | null;
  incidentType?: string;
  severity?: string;
  stopName?: string | null;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED" | string;
  createdAt?: string;
}

export default function ManagerSecurityScreen() {
  const { contentMaxWidth } = useResponsiveLayout();
  const [tab, setTab] = useState<"seats" | "face">("seats");
  const [seatAlerts, setSeatAlerts] = useState<SeatAlertItem[]>([]);
  const [incidents, setIncidents] = useState<SecurityIncidentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [seatRes, incRes] = await Promise.all([
        apiFetch("/api/transport-manager/seat-alerts?limit=60"),
        apiFetch("/api/transport-manager/incidents?limit=60"),
      ]);
      const sData = await seatRes.json().catch(() => ({}));
      const iData = await incRes.json().catch(() => ({}));
      if (seatRes.ok && sData.success) setSeatAlerts(Array.isArray(sData.alerts) ? sData.alerts : []);
      if (incRes.ok && iData.success) setIncidents(Array.isArray(iData.incidents) ? iData.incidents : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const patchSeat = async (
    id: string,
    status: "ACKNOWLEDGED" | "RESOLVED",
    resolutionKind?: "NON_HUMAN_OBJECT" | "FALSE_ALARM" | "OTHER"
  ) => {
    setBusyId(id);
    setMsg(null);
    try {
      const res = await apiFetch(`/api/transport-manager/seat-alerts/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status, ...(resolutionKind ? { resolutionKind } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not update alert.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg(status === "RESOLVED" ? "Seat alert resolved." : "Seat alert acknowledged.");
      void load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not update alert.");
    } finally {
      setBusyId(null);
    }
  };

  const patchIncident = async (id: string, status: "ACKNOWLEDGED" | "RESOLVED", falseAlert = false) => {
    setBusyId(id);
    setMsg(null);
    try {
      const res = await apiFetch(`/api/transport-manager/incidents/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status, ...(falseAlert ? { falseAlert: true } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.message || "Could not update incident.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg(status === "RESOLVED" ? "Face alert resolved." : "Face alert acknowledged.");
      void load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not update incident.");
    } finally {
      setBusyId(null);
    }
  };

  const openSeats = seatAlerts.filter((a) => a.status !== "RESOLVED").length;
  const openFace = incidents.filter((i) => i.status !== "RESOLVED").length;

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={BRAND_COLOR} />}
    >
      <View style={styles.segment}>
        <Pressable onPress={() => setTab("seats")} style={[styles.segBtn, tab === "seats" && styles.segActive]}>
          <Text style={[styles.segText, tab === "seats" && styles.segTextActive]}>
            Seat alerts ({openSeats})
          </Text>
        </Pressable>
        <Pressable onPress={() => setTab("face")} style={[styles.segBtn, tab === "face" && styles.segActive]}>
          <Text style={[styles.segText, tab === "face" && styles.segTextActive]}>
            Face camera ({openFace})
          </Text>
        </Pressable>
      </View>

      {msg ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{msg}</Text>
        </View>
      ) : null}

      {loading && !seatAlerts.length && !incidents.length ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : tab === "seats" ? (
        !seatAlerts.length ? (
          <View style={styles.card}>
            <Text style={styles.title}>No seat alerts</Text>
            <Text style={styles.muted}>Camera seat checks will appear here.</Text>
          </View>
        ) : (
          seatAlerts.map((a) => (
            <View key={a.id} style={styles.card}>
              <View style={styles.topRow}>
                <Text style={styles.title}>
                  {a.busNumber != null ? `Bus ${a.busNumber}` : "Bus"} · {a.alertKind.replace(/_/g, " ")}
                </Text>
                <Text style={[styles.badge, a.status === "RESOLVED" && styles.okBadge]}>
                  {a.status}
                </Text>
              </View>
              <Text style={styles.muted}>
                {[
                  a.seats.length ? `Seats: ${a.seats.join(", ")}` : null,
                  a.peopleCount != null ? `${a.peopleCount} in view` : null,
                  a.channel,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              <Text style={styles.meta}>
                {[a.routeName, a.shiftName, new Date(a.detectedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {a.status !== "RESOLVED" ? (
                <View style={styles.btnRow}>
                  <Pressable
                    disabled={busyId === a.id}
                    onPress={() => void patchSeat(a.id, "RESOLVED", "NON_HUMAN_OBJECT")}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryText}>Non-human</Text>
                  </Pressable>
                  <Pressable
                    disabled={busyId === a.id}
                    onPress={() => void patchSeat(a.id, "RESOLVED", "OTHER")}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryText}>Resolve</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ))
        )
      ) : !incidents.length ? (
        <View style={styles.card}>
          <Text style={styles.title}>No face-camera alerts</Text>
          <Text style={styles.muted}>Door/face camera security incidents appear here.</Text>
        </View>
      ) : (
        incidents.map((inc) => (
          <View key={inc.id} style={styles.card}>
            <View style={styles.topRow}>
              <Text style={styles.title}>
                {inc.busNumber != null ? `Bus ${inc.busNumber}` : inc.busId != null ? `Bus #${inc.busId}` : "Bus"} ·{" "}
                {(inc.incidentType || "ALERT").replace(/_/g, " ")}
              </Text>
              <Text style={[styles.badge, inc.status === "RESOLVED" && styles.okBadge]}>
                {inc.status}
              </Text>
            </View>
            <Text style={styles.muted}>
              {[inc.severity, inc.stopName || "Stop unknown"].filter(Boolean).join(" · ")}
            </Text>
            {inc.createdAt ? (
              <Text style={styles.meta}>
                {new Date(inc.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
              </Text>
            ) : null}
            {inc.status !== "RESOLVED" ? (
              <View style={styles.btnRow}>
                <Pressable
                  disabled={busyId === inc.id}
                  onPress={() => void patchIncident(inc.id, "RESOLVED", true)}
                  style={styles.secondaryBtn}
                >
                  <Text style={styles.secondaryText}>False alert</Text>
                </Pressable>
                <Pressable
                  disabled={busyId === inc.id}
                  onPress={() => void patchIncident(inc.id, "RESOLVED", false)}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryText}>Resolve</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  segment: { flexDirection: "row", backgroundColor: "#e5e7eb", borderRadius: 12, padding: 4, gap: 4 },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: "center" },
  segActive: { backgroundColor: "#ffffff" },
  segText: { fontSize: 13, fontWeight: "700", color: "#4b5563" },
  segTextActive: { color: BRAND_COLOR },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 15,
    gap: 6,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: "800", color: "#111827" },
  muted: { fontSize: 13, color: "#4b5563" },
  meta: { fontSize: 12, color: "#6b7280" },
  badge: { fontSize: 10, fontWeight: "800", backgroundColor: "#fef3c7", color: "#92400e", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  okBadge: { backgroundColor: "#d1fae5", color: "#065f46" },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 6 },
  primaryBtn: { flex: 1, backgroundColor: "#059669", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  primaryText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  secondaryBtn: { flex: 1, borderWidth: 1, borderColor: "#d1d5db", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  secondaryText: { color: "#374151", fontSize: 13, fontWeight: "700" },
  noticeBox: { backgroundColor: "#f5f3ff", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#ddd6fe" },
  noticeText: { color: BRAND_COLOR, fontSize: 13, fontWeight: "700" },
});
