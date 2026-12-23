import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { usePortalHref } from "@/navigation/hrefs";
import { CalendarDays, MapPin, TicketCheck, Users } from "lucide-react-native";
import { CallAlertPermissionCard } from "@/components/CallAlertPermissionCard";
import { OfflineBanner } from "@/components/OfflineBanner";
import { Alert, Badge, Button, Card, EmptyState, Input, SectionTitle, Stat } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useResponsiveLayout } from "@/lib/layout";
import { readCache, writeCache } from "@/lib/offline-store";
import { isLikelyOfflineError } from "@/lib/sync";
import { useTheme } from "@/lib/theme-context";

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
  const to = usePortalHref();
  const { colors } = useTheme();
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
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.primary} />
      }
    >
      <OfflineBanner offline={offline} savedAt={savedAt} onSync={() => void load()} syncing={loading} />
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <CallAlertPermissionCard />

      <View style={styles.quickRow}>
        <Button
          variant="secondary"
          label="Gate passes"
          icon={<TicketCheck size={16} color={colors.primary} />}
          onPress={() => router.push(to("gate-passes"))}
          style={styles.quickFlex}
        />
        <Button
          variant="secondary"
          label="Schedule"
          icon={<CalendarDays size={16} color={colors.primary} />}
          onPress={() => router.push(to("schedule"))}
          style={styles.quickFlex}
        />
        <Button
          variant="secondary"
          label="Commute"
          icon={<MapPin size={16} color={colors.primary} />}
          onPress={() => router.push(to("commute"))}
          style={styles.quickFlex}
        />
      </View>

      <View style={styles.statsRow}>
        <Stat label="Boarded" value={data?.stats.totalBoarded ?? 0} tone="success" />
        <Stat label="Pending" value={data?.stats.pending ?? 0} tone="warning" />
        <Stat label="Enrolled" value={data?.stats.totalEnrolled ?? 0} tone="primary" />
      </View>

      <Card>
        <SectionTitle>Today&apos;s class bus arrivals ({filtered.length})</SectionTitle>
        <Input
          value={query}
          onChangeText={setQuery}
          placeholder="Search student, class, or bus…"
        />

        {loading && !data ? (
          <ActivityIndicator size="large" color={colors.primary} style={{ marginVertical: 20 }} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users size={24} color={colors.mutedForeground} />}
            title="No students found"
            description="Students assigned to your classes appear here once today's buses run."
          />
        ) : (
          filtered.map((row) => {
            const present = row.status === "Present";
            return (
              <View key={row.id} style={[styles.studentRow, { borderTopColor: colors.border }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{row.studentName}</Text>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                    {[row.className, present ? publicBusLabel(row.busName) : null, present ? row.boardingTime : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                <Badge tone={present ? "green" : "neutral"}>{row.status}</Badge>
              </View>
            );
          })
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  quickRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  quickFlex: { flex: 1, minWidth: 100, paddingHorizontal: 10 },
  statsRow: { flexDirection: "row", gap: 10 },
  studentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
});
