import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Card, SectionTitle } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { to12h } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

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
  const { colors } = useTheme();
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
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.primary} />
      }
    >
      {loading && !classes.length ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <>
          <Card>
            <SectionTitle>Assigned classes ({classes.length})</SectionTitle>
            {!classes.length ? (
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No classes assigned yet.</Text>
            ) : (
              classes.map((cls) => {
                const classSched = schedules.filter((r) => r.class_id === cls.id);
                return (
                  <View key={cls.id} style={[styles.item, { borderTopColor: colors.border }]}>
                    <Text style={[TYPE.bodyStrong, { fontSize: 15, color: colors.foreground }]}>{cls.name}</Text>
                    <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                      {[cls.department, cls.semester ? `Sem ${cls.semester}` : null]
                        .filter(Boolean)
                        .join(" · ") || "Class section"}
                    </Text>
                    <Text style={[TYPE.labelStrong, { color: colors.primary }]}>
                      {cls.activeCommuters ?? 0} commuters / {cls.studentCount ?? 0} enrolled
                    </Text>
                    {classSched.length ? (
                      <View style={styles.schedList}>
                        {classSched.slice(0, 7).map((sc, idx) => {
                          const sh = sc.shift_id ? shiftMap.get(sc.shift_id) : null;
                          return (
                            <Text key={`${cls.id}-${sc.day_of_week}-${idx}`} style={[TYPE.label, { color: colors.foreground }]}>
                              {sc.day_of_week}: {sh?.name || "Shift"}{" "}
                              {sh?.start_time ? `(${to12h(sh.start_time)})` : ""}
                            </Text>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </Card>

          <Card>
            <SectionTitle>Daily commuter shifts</SectionTitle>
            {!shifts.length ? (
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No active shifts available.</Text>
            ) : (
              shifts.map((s) => (
                <View key={s.id} style={[styles.item, { borderTopColor: colors.border }]}>
                  <Text style={[TYPE.bodyStrong, { fontSize: 15, color: colors.foreground }]}>{s.name}</Text>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                    {[
                      s.start_time && s.end_time
                        ? `${to12h(s.start_time)} – ${to12h(s.end_time)}`
                        : to12h(s.start_time),
                      s.direction?.replace(/_/g, " "),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
              ))
            )}
          </Card>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  item: { borderTopWidth: 1, paddingTop: 10, gap: 2 },
  schedList: { marginTop: 4, gap: 2 },
});
