import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { apiFetch } from "@/lib/auth";
import { BRAND_COLOR } from "@/lib/config";
import { useResponsiveLayout } from "@/lib/layout";

interface ClassItem {
  id: string;
  name: string;
  department?: string;
  semester?: string;
  studentCount?: number;
  activeCommuters?: number;
}

interface ShiftItem {
  id: string;
  name: string;
  direction?: string;
  start_time?: string;
  end_time?: string;
}

interface ScheduleRow {
  class_id?: string;
  day_of_week?: string;
  shift_id?: string;
}

export default function TeacherScheduleScreen() {
  const { contentMaxWidth } = useResponsiveLayout();
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [shifts, setShifts] = useState<ShiftItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/teacher/schedule-shift");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setClasses(Array.isArray(data.classes) ? data.classes : []);
        setShifts(Array.isArray(data.shifts) ? data.shifts : []);
        setSchedules(Array.isArray(data.schedules) ? data.schedules : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shiftMap = new Map(shifts.map((s) => [s.id, s]));

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={BRAND_COLOR} />}
    >
      {loading && !classes.length ? (
        <ActivityIndicator size="large" color={BRAND_COLOR} style={{ marginTop: 40 }} />
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Assigned classes ({classes.length})</Text>
            {!classes.length ? (
              <Text style={styles.muted}>No classes assigned yet.</Text>
            ) : (
              classes.map((cls) => {
                const classSched = schedules.filter((r) => r.class_id === cls.id);
                return (
                  <View key={cls.id} style={styles.item}>
                    <Text style={styles.itemTitle}>{cls.name}</Text>
                    <Text style={styles.muted}>
                      {[cls.department, cls.semester ? `Sem ${cls.semester}` : null]
                        .filter(Boolean)
                        .join(" · ") || "Class section"}
                    </Text>
                    <Text style={styles.meta}>
                      {cls.activeCommuters ?? 0} commuters / {cls.studentCount ?? 0} enrolled
                    </Text>
                    {classSched.length ? (
                      <View style={styles.schedList}>
                        {classSched.slice(0, 7).map((sc, idx) => {
                          const sh = sc.shift_id ? shiftMap.get(sc.shift_id) : null;
                          return (
                            <Text key={`${cls.id}-${sc.day_of_week}-${idx}`} style={styles.schedLine}>
                              {sc.day_of_week}: {sh?.name || "Shift"}{" "}
                              {sh?.start_time ? `(${sh.start_time.slice(0, 5)})` : ""}
                            </Text>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Daily commuter shifts</Text>
            {!shifts.length ? (
              <Text style={styles.muted}>No active shifts available.</Text>
            ) : (
              shifts.map((s) => (
                <View key={s.id} style={styles.item}>
                  <Text style={styles.itemTitle}>{s.name}</Text>
                  <Text style={styles.muted}>
                    {[
                      s.start_time && s.end_time ? `${s.start_time.slice(0, 5)} – ${s.end_time.slice(0, 5)}` : s.start_time?.slice(0, 5),
                      s.direction?.replace(/_/g, " "),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
              ))
            )}
          </View>
        </>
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
    gap: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
  item: {
    borderTopWidth: 1,
    borderTopColor: "#f3f4f6",
    paddingTop: 10,
    gap: 2,
  },
  itemTitle: { fontSize: 15, fontWeight: "700", color: "#111827" },
  muted: { fontSize: 13, color: "#6b7280" },
  meta: { fontSize: 12, color: BRAND_COLOR, fontWeight: "700", marginTop: 2 },
  schedList: { marginTop: 4, gap: 2 },
  schedLine: { fontSize: 12, color: "#374151" },
});
