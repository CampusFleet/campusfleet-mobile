import { useCallback, useEffect, useMemo, useState } from "react";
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
import { useRouter } from "expo-router";
import { OfflineBanner } from "@/components/OfflineBanner";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";
import { readCache, writeCache } from "@/lib/offline-store";
import { isLikelyOfflineError } from "@/lib/sync";

interface ArrivalRow {
  id: string;
  studentId: string;
  studentName: string;
  className: string;
  busName: string;
  boardingTime: string;
  status: "Present" | "Absent" | string;
}

interface ArrivalsPayload {
  arrivals: ArrivalRow[];
  stats: { totalBoarded: number; totalEnrolled: number; pending: number };
}

function publicBusLabel(raw: string): string {
  if (!raw || /^trip\s+/i.test(raw.trim())) return "Bus assigned";
  return raw;
}

export function TeacherHomeView({ userId }: { userId: string }) {
  const router = useRouter();
  const { contentMaxWidth } = useResponsiveLayout();
  const [data, setData] = useState<ArrivalsPayload | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/teacher/today-arrivals");
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.message || json.error || "Could not load today's arrivals.");
      }
      const next: ArrivalsPayload = {
        arrivals: Array.isArray(json.arrivals) ? json.arrivals : [],
        stats: json.stats || { totalBoarded: 0, totalEnrolled: 0, pending: 0 },
      };
      setData(next);
      setOffline(false);
      setSavedAt(await writeCache(userId, "teacher-arrivals", next));
    } catch (err) {
      if (isLikelyOfflineError(err)) setOffline(true);
      else setError(err instanceof Error ? err.message : "Could not load today's arrivals.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void readCache<ArrivalsPayload>(userId, "teacher-arrivals").then((c) => {
      if (c) {
        setData(c.data);
        setSavedAt(c.savedAt);
      }
    });
    void load();
  }, [userId, load]);

  const filtered = useMemo(() => {
    const list = data?.arrivals ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (a) =>
        a.studentName.toLowerCase().includes(q) ||
        a.className.toLowerCase().includes(q) ||
        publicBusLabel(a.busName).toLowerCase().includes(q)
    );
  }, [data?.arrivals, query]);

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

      <View style={styles.quickRow}>
        <Pressable onPress={() => router.push("/teacher-gate-passes")} style={styles.quickBtn}>
          <Text style={styles.quickText}>Gate passes</Text>
        </Pressable>
        <Pressable onPress={() => router.push("/teacher-schedule")} style={styles.quickBtn}>
          <Text style={styles.quickText}>Schedule</Text>
        </Pressable>
        <Pressable onPress={() => router.push("/teacher-commute")} style={styles.quickBtn}>
          <Text style={styles.quickText}>My commute</Text>
        </Pressable>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statVal}>{data?.stats.totalBoarded ?? 0}</Text>
          <Text style={styles.statLbl}>Boarded</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statVal}>{data?.stats.pending ?? 0}</Text>
          <Text style={styles.statLbl}>Absent</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statVal}>{data?.stats.totalEnrolled ?? 0}</Text>
          <Text style={styles.statLbl}>Enrolled</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Today&apos;s class bus arrivals ({filtered.length})</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search student, class, or bus…"
          placeholderTextColor="#9ca3af"
          style={styles.search}
        />

        {loading && !data ? (
          <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginVertical: 20 }} />
        ) : filtered.length === 0 ? (
          <Text style={styles.muted}>No students found for your assigned classes.</Text>
        ) : (
          filtered.map((row) => {
            const present = row.status === "Present";
            return (
              <View key={row.id} style={styles.studentRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.studentName}>{row.studentName}</Text>
                  <Text style={styles.muted}>
                    {[row.className, present ? publicBusLabel(row.busName) : null, present ? row.boardingTime : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                <Text style={[styles.badge, present ? styles.presentBadge : styles.absentBadge]}>
                  {row.status}
                </Text>
              </View>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 28 },
  quickRow: { flexDirection: "row", gap: 8 },
  quickBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#ddd6fe",
    backgroundColor: "#faf5ff",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  quickText: { color: BRAND_COLOR, fontSize: 13, fontWeight: "700" },
  statsRow: { flexDirection: "row", gap: 10 },
  statCard: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    alignItems: "center",
  },
  statVal: { fontSize: 22, fontWeight: "900", color: BRAND_COLOR },
  statLbl: { fontSize: 12, color: "#6b7280", fontWeight: "600", marginTop: 2 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
  search: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: "#111827",
    backgroundColor: "#f9fafb",
  },
  studentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#f3f4f6",
  },
  studentName: { fontSize: 14, fontWeight: "700", color: "#111827" },
  muted: { fontSize: 12, color: "#6b7280", marginTop: 1 },
  badge: { fontSize: 11, fontWeight: "800", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  presentBadge: { backgroundColor: "#d1fae5", color: "#065f46" },
  absentBadge: { backgroundColor: "#f3f4f6", color: "#6b7280" },
  errorBox: { backgroundColor: "#fef2f2", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#fecaca" },
  errorText: { color: "#b91c1c", fontSize: 13 },
});
