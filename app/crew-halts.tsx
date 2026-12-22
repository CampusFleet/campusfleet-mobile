import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { useLocalSearchParams } from "expo-router";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";
import type { DutyHalt } from "@/lib/types";

export default function CrewHaltsScreen() {
  const { contentMaxWidth } = useResponsiveLayout();
  const params = useLocalSearchParams<{ tripId?: string }>();
  const tripId = typeof params.tripId === "string" ? params.tripId : undefined;

  const [halts, setHalts] = useState<DutyHalt[]>([]);
  const [loading, setLoading] = useState(false);
  const [sosNote, setSosNote] = useState("");
  const [sosBusy, setSosBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!tripId) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/dispatch/halt-requests?tripId=${encodeURIComponent(tripId)}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setHalts(Array.isArray(data.requests) ? (data.requests as DutyHalt[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateHalt = async (studentId: string, status: "APPROVED" | "REJECTED" | "COMPLETED") => {
    if (!tripId) return;
    try {
      const res = await apiFetch("/api/dispatch/halt-requests", {
        method: "PATCH",
        body: JSON.stringify({ tripId, studentId, status }),
      });
      if (!res.ok) throw new Error("Could not update request.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setHalts((prev) => prev.map((h) => (h.studentId === studentId ? { ...h, status } : h)));
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not update request." });
    }
  };

  const triggerSos = (type: "BREAKDOWN" | "TRAFFIC" | "MEDICAL", label: string) => {
    if (!tripId) return;
    Alert.alert(
      `Send ${label}?`,
      type === "TRAFFIC"
        ? "This notifies the transport office of the delay."
        : "This rings transport managers' phones immediately like an emergency call.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Send now",
          style: type === "TRAFFIC" ? "default" : "destructive",
          onPress: async () => {
            setSosBusy(true);
            setMsg(null);
            try {
              let coords: { latitude: number; longitude: number } | null = null;
              const perm = await Location.getForegroundPermissionsAsync();
              if (perm.granted) {
                const pos = await Location.getCurrentPositionAsync({
                  accuracy: Location.Accuracy.Balanced,
                }).catch(() => null);
                if (pos) coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
              }
              const res = await apiFetch("/api/crew/sos", {
                method: "POST",
                body: JSON.stringify({
                  tripId,
                  type,
                  note: sosNote.trim() || undefined,
                  ...(coords ? coords : {}),
                }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok || !data.success) throw new Error(data.error || "Could not send alert.");
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
              setSosNote("");
              setMsg({ ok: true, text: `${label} sent to the transport office.` });
            } catch (e) {
              setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not send alert." });
            } finally {
              setSosBusy(false);
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={BRAND_COLOR} />}
    >
      {msg ? (
        <View style={[styles.msgBox, msg.ok ? styles.okBox : styles.errBox]}>
          <Text style={[styles.msgText, msg.ok ? styles.okText : styles.errText]}>{msg.text}</Text>
        </View>
      ) : null}

      <View style={styles.sosCard}>
        <Text style={styles.sosKicker}>EMERGENCY &amp; INCIDENTS</Text>
        <Text style={styles.muted}>
          Medical and breakdown alerts ring transport managers loudly like a phone call.
        </Text>
        <TextInput
          value={sosNote}
          onChangeText={setSosNote}
          placeholder="Optional details (landmark, issue)…"
          placeholderTextColor="#9ca3af"
          maxLength={500}
          style={styles.input}
        />
        <View style={styles.sosRow}>
          <Pressable
            disabled={sosBusy || !tripId}
            onPress={() => triggerSos("MEDICAL", "Medical SOS")}
            style={[styles.sosBtn, styles.sosCritical]}
          >
            <Text style={styles.sosBtnText}>Medical SOS</Text>
          </Pressable>
          <Pressable
            disabled={sosBusy || !tripId}
            onPress={() => triggerSos("BREAKDOWN", "Breakdown SOS")}
            style={[styles.sosBtn, styles.sosHigh]}
          >
            <Text style={styles.sosBtnText}>Breakdown</Text>
          </Pressable>
          <Pressable
            disabled={sosBusy || !tripId}
            onPress={() => triggerSos("TRAFFIC", "Traffic delay")}
            style={[styles.sosBtn, styles.sosMed]}
          >
            <Text style={styles.sosBtnText}>Traffic</Text>
          </Pressable>
        </View>
        {sosBusy ? <ActivityIndicator color="#dc2626" /> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Wait-for-me requests ({halts.length})</Text>
        {!halts.length ? (
          <Text style={styles.muted}>No active halt requests right now.</Text>
        ) : (
          halts.map((h) => (
            <View key={h.studentId} style={styles.haltCard}>
              <View style={styles.haltTop}>
                <Text style={styles.haltName}>{h.studentName || "Student"}</Text>
                <Text style={styles.badge}>{h.status}</Text>
              </View>
              <Text style={styles.muted}>
                GPS: {h.latitude.toFixed(4)}, {h.longitude.toFixed(4)}
              </Text>
              {h.status === "PENDING" ? (
                <View style={styles.haltActions}>
                  <Pressable onPress={() => void updateHalt(h.studentId, "APPROVED")} style={styles.approveBtn}>
                    <Text style={styles.approveText}>Wait</Text>
                  </Pressable>
                  <Pressable onPress={() => void updateHalt(h.studentId, "REJECTED")} style={styles.rejectBtn}>
                    <Text style={styles.rejectText}>Cannot wait</Text>
                  </Pressable>
                </View>
              ) : h.status === "APPROVED" ? (
                <Pressable onPress={() => void updateHalt(h.studentId, "COMPLETED")} style={styles.approveBtn}>
                  <Text style={styles.approveText}>Picked up / Done</Text>
                </Pressable>
              ) : null}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  sosCard: {
    backgroundColor: "#fef2f2",
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1.5,
    borderColor: "#fca5a5",
  },
  sosKicker: { fontSize: 12, fontWeight: "800", color: "#b91c1c", letterSpacing: 0.6 },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
  muted: { fontSize: 13, color: "#6b7280" },
  input: {
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#111827",
    backgroundColor: "#ffffff",
  },
  sosRow: { flexDirection: "row", gap: 8 },
  sosBtn: { flex: 1, borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  sosCritical: { backgroundColor: "#991b1b" },
  sosHigh: { backgroundColor: "#dc2626" },
  sosMed: { backgroundColor: "#d97706" },
  sosBtnText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  haltCard: {
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    gap: 6,
  },
  haltTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  haltName: { flex: 1, fontSize: 14, fontWeight: "700", color: "#111827" },
  badge: { fontSize: 10, fontWeight: "800", color: BRAND_COLOR, backgroundColor: "#ede9fe", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  haltActions: { flexDirection: "row", gap: 8 },
  approveBtn: { flex: 1, backgroundColor: "#059669", borderRadius: 9, paddingVertical: 9, alignItems: "center" },
  approveText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  rejectBtn: { flex: 1, backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#fecaca", borderRadius: 9, paddingVertical: 9, alignItems: "center" },
  rejectText: { color: "#b91c1c", fontSize: 13, fontWeight: "700" },
  msgBox: { borderRadius: 12, padding: 12, borderWidth: 1 },
  okBox: { backgroundColor: "#ecfdf5", borderColor: "#6ee7b7" },
  errBox: { backgroundColor: "#fef2f2", borderColor: "#fecaca" },
  msgText: { fontSize: 13, fontWeight: "700" },
  okText: { color: "#065f46" },
  errText: { color: "#b91c1c" },
});
