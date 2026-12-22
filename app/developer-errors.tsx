import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";

interface ErrorGroup {
  fingerprint: string;
  kind: "server" | "client";
  message: string;
  path: string | null;
  lastSeen: string;
  count: number;
  status: "open" | "fixed" | "ignored";
}

export default function DeveloperErrorsScreen() {
  const { contentMaxWidth } = useResponsiveLayout();
  const [filter, setFilter] = useState<"open" | "fixed" | "ignored">("open");
  const [groups, setGroups] = useState<ErrorGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyFp, setBusyFp] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/developer/errors?status=${filter}&days=14`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setGroups(Array.isArray(data.groups) ? (data.groups as ErrorGroup[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (fingerprint: string, status: "open" | "fixed" | "ignored") => {
    setBusyFp(fingerprint);
    try {
      const res = await apiFetch("/api/developer/errors", {
        method: "PATCH",
        body: JSON.stringify({ fingerprint, status }),
      });
      if (res.ok) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setGroups((prev) => prev.filter((g) => g.fingerprint !== fingerprint));
      }
    } finally {
      setBusyFp(null);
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
      <View style={styles.segment}>
        {(["open", "fixed", "ignored"] as const).map((s) => (
          <Pressable
            key={s}
            onPress={() => setFilter(s)}
            style={[styles.segBtn, filter === s && styles.segActive]}
          >
            <Text style={[styles.segText, filter === s && styles.segTextActive]}>
              {s.toUpperCase()}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading && !groups.length ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : !groups.length ? (
        <View style={styles.card}>
          <Text style={styles.title}>No {filter} errors</Text>
          <Text style={styles.muted}>Pull down to refresh the error inbox.</Text>
        </View>
      ) : (
        groups.map((g) => (
          <View key={g.fingerprint} style={styles.card}>
            <View style={styles.topRow}>
              <Text style={styles.kind}>{g.kind.toUpperCase()}</Text>
              <Text style={styles.count}>{g.count}×</Text>
            </View>
            <Text style={styles.msg}>{g.message}</Text>
            <Text style={styles.meta}>
              {[g.path, new Date(g.lastSeen).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <View style={styles.btnRow}>
              {filter !== "fixed" ? (
                <Pressable
                  disabled={busyFp === g.fingerprint}
                  onPress={() => void setStatus(g.fingerprint, "fixed")}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryText}>Mark fixed</Text>
                </Pressable>
              ) : null}
              {filter !== "ignored" ? (
                <Pressable
                  disabled={busyFp === g.fingerprint}
                  onPress={() => void setStatus(g.fingerprint, "ignored")}
                  style={styles.secondaryBtn}
                >
                  <Text style={styles.secondaryText}>Ignore</Text>
                </Pressable>
              ) : (
                <Pressable
                  disabled={busyFp === g.fingerprint}
                  onPress={() => void setStatus(g.fingerprint, "open")}
                  style={styles.secondaryBtn}
                >
                  <Text style={styles.secondaryText}>Reopen</Text>
                </Pressable>
              )}
            </View>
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
  segText: { fontSize: 12, fontWeight: "800", color: "#4b5563" },
  segTextActive: { color: BRAND_COLOR },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 15,
    gap: 6,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  kind: { fontSize: 11, fontWeight: "800", color: BRAND_COLOR, letterSpacing: 0.5 },
  count: { fontSize: 12, fontWeight: "800", color: "#b91c1c" },
  title: { fontSize: 16, fontWeight: "800", color: "#111827" },
  msg: { fontSize: 14, fontWeight: "600", color: "#111827", lineHeight: 20 },
  muted: { fontSize: 13, color: "#6b7280" },
  meta: { fontSize: 11, color: "#6b7280" },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 6 },
  primaryBtn: { flex: 1, backgroundColor: "#059669", borderRadius: 10, paddingVertical: 9, alignItems: "center" },
  primaryText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  secondaryBtn: { flex: 1, borderWidth: 1, borderColor: "#d1d5db", borderRadius: 10, paddingVertical: 9, alignItems: "center" },
  secondaryText: { color: "#374151", fontSize: 13, fontWeight: "700" },
});
