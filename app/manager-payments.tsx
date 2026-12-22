import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";

interface SubmissionItem {
  id: string;
  student_name?: string | null;
  amount?: number | null;
  status?: string | null;
  reference_no?: string | null;
  created_at?: string | null;
}

export default function ManagerPaymentsScreen() {
  const { contentMaxWidth } = useResponsiveLayout();
  const [items, setItems] = useState<SubmissionItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/payments/approvals?status=PENDING");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setItems(Array.isArray(data.submissions) ? (data.submissions as SubmissionItem[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={BRAND_COLOR} />}
    >
      <View style={styles.banner}>
        <Text style={styles.bannerText}>
          Pending fee submissions ({items.length}). Full receipt verification runs on CampusFleet Desktop.
        </Text>
      </View>

      {loading && !items.length ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : !items.length ? (
        <View style={styles.card}>
          <Text style={styles.title}>No pending fee submissions</Text>
          <Text style={styles.muted}>Everything is caught up right now.</Text>
        </View>
      ) : (
        items.map((sub) => (
          <View key={sub.id} style={styles.card}>
            <View style={styles.topRow}>
              <Text style={styles.title}>{sub.student_name || "Student"}</Text>
              <Text style={styles.amt}>{sub.amount != null ? `₹${sub.amount}` : "Amount not set"}</Text>
            </View>
            <Text style={styles.muted}>
              {[
                sub.reference_no ? `Ref: ${sub.reference_no}` : null,
                sub.created_at
                  ? new Date(sub.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  banner: { backgroundColor: "#ede9fe", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#ddd6fe" },
  bannerText: { color: "#4c1d95", fontSize: 12, fontWeight: "700" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 15,
    gap: 4,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: "800", color: "#111827" },
  amt: { fontSize: 15, fontWeight: "800", color: "#059669" },
  muted: { fontSize: 12, color: "#6b7280" },
});
