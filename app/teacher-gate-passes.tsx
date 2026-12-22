import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";

interface GatePassItem {
  id: string;
  studentName: string | null;
  className: string | null;
  shiftName: string | null;
  departs: string | null;
  busNumber: number | null;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN" | "EXPIRED" | string;
  teacherRemarks: string | null;
}

export default function TeacherGatePassesScreen() {
  const { contentMaxWidth } = useResponsiveLayout();
  const [items, setItems] = useState<GatePassItem[]>([]);
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/teacher/early-departures");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setItems(Array.isArray(data.requests) ? (data.requests as GatePassItem[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const review = async (requestId: string, status: "APPROVED" | "REJECTED") => {
    setBusyId(requestId);
    setMsg(null);
    try {
      const res = await apiFetch("/api/teacher/early-departures", {
        method: "PATCH",
        body: JSON.stringify({
          requestId,
          status,
          remarks: (remarks[requestId] || "").trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not update request.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg(status === "APPROVED" ? "Gate pass approved." : "Gate pass rejected.");
      void load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not update request.");
    } finally {
      setBusyId(null);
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
      {msg ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{msg}</Text>
        </View>
      ) : null}

      {loading && !items.length ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : !items.length ? (
        <View style={styles.card}>
          <Text style={styles.title}>No gate pass requests</Text>
          <Text style={styles.muted}>Leave-early requests from your students appear here.</Text>
        </View>
      ) : (
        items.map((item) => (
          <View key={item.id} style={styles.card}>
            <View style={styles.topRow}>
              <Text style={styles.title}>{item.studentName || "Student"}</Text>
              <Text
                style={[
                  styles.badge,
                  item.status === "APPROVED" && styles.okBadge,
                  item.status === "REJECTED" && styles.errBadge,
                ]}
              >
                {item.status}
              </Text>
            </View>
            <Text style={styles.meta}>
              {[item.className, item.shiftName, item.departs ? `Departs ${item.departs}` : null]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <Text style={styles.reason}>{item.reason}</Text>
            {item.busNumber ? <Text style={styles.okText}>Assigned bus: Bus {item.busNumber}</Text> : null}
            {item.teacherRemarks ? <Text style={styles.muted}>Remarks: {item.teacherRemarks}</Text> : null}

            {item.status === "PENDING" ? (
              <View style={styles.actionsWrap}>
                <TextInput
                  value={remarks[item.id] || ""}
                  onChangeText={(text) => setRemarks((prev) => ({ ...prev, [item.id]: text }))}
                  placeholder="Optional remark…"
                  placeholderTextColor="#9ca3af"
                  style={styles.input}
                />
                <View style={styles.btnRow}>
                  <Pressable
                    disabled={busyId === item.id}
                    onPress={() => void review(item.id, "APPROVED")}
                    style={styles.approveBtn}
                  >
                    <Text style={styles.approveText}>Approve</Text>
                  </Pressable>
                  <Pressable
                    disabled={busyId === item.id}
                    onPress={() => void review(item.id, "REJECTED")}
                    style={styles.rejectBtn}
                  >
                    <Text style={styles.rejectText}>Reject</Text>
                  </Pressable>
                </View>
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
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    gap: 6,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: "800", color: "#111827" },
  meta: { fontSize: 12, color: BRAND_COLOR, fontWeight: "600" },
  reason: { fontSize: 14, color: "#374151", lineHeight: 20, marginTop: 2 },
  muted: { fontSize: 12, color: "#6b7280" },
  okText: { fontSize: 12, color: "#059669", fontWeight: "700" },
  badge: { fontSize: 10, fontWeight: "800", backgroundColor: "#fef3c7", color: "#92400e", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  okBadge: { backgroundColor: "#d1fae5", color: "#065f46" },
  errBadge: { backgroundColor: "#fee2e2", color: "#991b1b" },
  actionsWrap: { gap: 8, marginTop: 6 },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: "#111827",
    backgroundColor: "#f9fafb",
  },
  btnRow: { flexDirection: "row", gap: 8 },
  approveBtn: { flex: 1, backgroundColor: "#059669", borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  approveText: { color: "#ffffff", fontWeight: "700", fontSize: 14 },
  rejectBtn: { flex: 1, backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fecaca", borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  rejectText: { color: "#b91c1c", fontWeight: "700", fontSize: 14 },
  noticeBox: { backgroundColor: "#f5f3ff", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#ddd6fe" },
  noticeText: { color: BRAND_COLOR, fontSize: 13, fontWeight: "700" },
});
