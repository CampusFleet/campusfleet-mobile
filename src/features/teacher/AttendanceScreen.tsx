/**
 * Attendance and arrivals (web /teacher/attendance): which students in the teacher's classes boarded a bus today.
 * Filter by class and status, search by student, bus or class. Data: GET /api/teacher/today-arrivals (session-scoped).
 * Bus labels never show a trip id (safeBusLabel).
 */
import { useMemo, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { CheckCircle2, Search, Users, XCircle } from "lucide-react-native";
import { Badge, Card, EmptyState, Field, Input, QueryState, Screen, Segmented, Skeleton, Stat } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { PickerField } from "@/features/shared/ui";
import { safeBusLabel, useArrivals, type Arrival } from "./api";

type Status = "ALL" | "PRESENT" | "ABSENT";

export function TeacherAttendanceScreen() {
  const { colors } = useTheme();
  const q = useArrivals();
  const [classId, setClassId] = useState("ALL");
  const [status, setStatus] = useState<Status>("ALL");
  const [search, setSearch] = useState("");

  const classes = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of q.data?.arrivals ?? []) if (a.classId) m.set(a.classId, a.className || "Class");
    return [...m.entries()].map(([id, name]) => ({ id, name }));
  }, [q.data]);

  return (
    <Screen onRefresh={() => q.refetch()}>
      <QueryState query={q} skeleton={<Skeleton lines={5} height={56} />}>
        {(d) => {
          const scoped = classId === "ALL" ? d.arrivals : d.arrivals.filter((a) => a.classId === classId);
          const present = scoped.filter((a) => a.status === "Present").length;
          const needle = search.trim().toLowerCase();
          const shown = scoped.filter((a) => {
            if (status === "PRESENT" && a.status !== "Present") return false;
            if (status === "ABSENT" && a.status === "Present") return false;
            if (!needle) return true;
            return [a.studentName, safeBusLabel(a.busName), a.className].some((v) => (v || "").toLowerCase().includes(needle));
          });
          return (
            <>
              <View style={styles.stats}>
                <Stat label="Students" value={scoped.length} />
                <Stat label="Boarded" value={present} tone="success" />
                <Stat label="Not boarded" value={scoped.length - present} tone={scoped.length - present ? "warning" : "default"} />
              </View>
              {classes.length > 1 ? (
                <Field label="Class">
                  <PickerField title="Class" placeholder="All classes" value={classId} onChange={setClassId} options={[{ value: "ALL", label: "All classes" }, ...classes.map((c) => ({ value: c.id, label: c.name }))]} />
                </Field>
              ) : null}
              <Segmented<Status>
                value={status}
                onChange={setStatus}
                options={[
                  { value: "ALL", label: "All" },
                  { value: "PRESENT", label: "Boarded" },
                  { value: "ABSENT", label: "Not boarded" },
                ]}
              />
              <View>
                <Input value={search} onChangeText={setSearch} placeholder="Search student, bus or class" accessibilityLabel="Search" style={{ paddingLeft: 38 }} />
                <View style={styles.searchIcon} pointerEvents="none">
                  <Search size={16} color={colors.mutedForeground} />
                </View>
              </View>
              {d.arrivals.length === 0 ? (
                <Card>
                  <EmptyState icon={<Users size={24} color={colors.mutedForeground} />} title="No students yet" description="Students in your classes show here. Ask the transport office to link your classes." />
                </Card>
              ) : shown.length === 0 ? (
                <Card>
                  <EmptyState icon={<Search size={24} color={colors.mutedForeground} />} title="No match" description="Try another filter or search." />
                </Card>
              ) : (
                <FlatList data={shown} scrollEnabled={false} keyExtractor={(a) => a.id} contentContainerStyle={{ gap: SPACING.sm }} renderItem={({ item }) => <ArrivalRow a={item} />} />
              )}
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}

function ArrivalRow({ a }: { a: Arrival }) {
  const { colors } = useTheme();
  const boarded = a.status === "Present";
  const bus = safeBusLabel(a.busName);
  return (
    <View style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]} accessible accessibilityLabel={`${a.studentName}, ${boarded ? `boarded${bus ? ` ${bus}` : ""}${a.boardingTime ? ` at ${a.boardingTime}` : ""}` : "not boarded"}`}>
      <View style={styles.flex}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
          {a.studentName}
        </Text>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
          {[a.className, boarded ? bus : null, boarded && a.boardingTime && a.boardingTime !== "—" ? a.boardingTime : null].filter(Boolean).join(" · ")}
        </Text>
      </View>
      {boarded ? (
        <Badge tone="green" icon={<CheckCircle2 size={12} color={colors.success} />}>
          Boarded
        </Badge>
      ) : (
        <Badge icon={<XCircle size={12} color={colors.mutedForeground} />}>Not boarded</Badge>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stats: { flexDirection: "row", gap: SPACING.sm },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: SPACING.md, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: 14, borderWidth: 1 },
  searchIcon: { position: "absolute", left: 12, top: 0, bottom: 0, justifyContent: "center" },
});
