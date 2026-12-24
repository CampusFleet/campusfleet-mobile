import { CallAlertPermissionCard } from "@/components/CallAlertPermissionCard";
/**
 * Teacher desk (web /teacher): today's numbers, "What do you need?" cards and the teacher's classes.
 * Built from the same server data as the web page: classes and counts (GET /api/teacher/schedule-shift),
 * today's boardings (GET /api/teacher/today-arrivals) and waiting gate passes (GET /api/teacher/early-departures).
 */
import { StyleSheet, Text, View } from "react-native";
import { Stack, router } from "expo-router";
import { BusFront, CheckCircle2, Clock, GraduationCap, Settings, ShieldCheck } from "lucide-react-native";
import { Badge, Card, EmptyState, ListRow, QueryState, Screen, SectionTitle, Skeleton, Stat } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { AlertsBell } from "@/features/shared/AlertsBell";
import { CardHeader } from "@/features/shared/ui";
import { useArrivals, useGatePasses, useTeacherSchedule } from "./api";

const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export function TeacherHomeScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const to = usePortalHref();
  const schedule = useTeacherSchedule();
  const arrivals = useArrivals();
  const passes = useGatePasses();
  const classes = schedule.data?.classes ?? [];
  const totalStudents = classes.reduce((n, c) => n + c.studentCount, 0);
  const boarded = arrivals.data?.stats.totalBoarded;
  const waiting = passes.data?.filter((p) => p.status === "PENDING" && (!p.requestDate || p.requestDate === todayIst())).length;

  return (
    <Screen onRefresh={() => Promise.all([schedule.refetch(), arrivals.refetch(), passes.refetch()])}>
      <CallAlertPermissionCard />
      <Stack.Screen options={{ headerRight: () => <AlertsBell audience="commuter" /> }} />
      {user?.fullName ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{`Welcome, ${user.fullName}.`}</Text> : null}
      <View style={styles.stats}>
        <Stat label="Classes" value={schedule.data ? classes.length : "…"} />
        <Stat label="Students" value={schedule.data ? totalStudents : "…"} />
      </View>
      <View style={styles.stats}>
        <Stat label="Arrived today" value={boarded ?? "…"} tone="success" />
        <Stat label="Gate passes" value={waiting ?? "…"} tone={waiting ? "warning" : "default"} />
      </View>

      <SectionTitle>What do you need?</SectionTitle>
      <View style={{ gap: SPACING.sm }}>
        <ListRow
          label="Attendance and arrivals"
          hint={`See which students boarded a bus today${boarded != null ? ` · ${boarded} boarded` : ""}`}
          icon={<CheckCircle2 size={18} color={colors.success} />}
          onPress={() => router.push(to("attendance"))}
        />
        <ListRow
          label="Class timetable"
          hint="Set the weekly arrival and departure shift for each class"
          icon={<Clock size={18} color={colors.primary} />}
          onPress={() => router.navigate(to("schedule"))}
        />
        <ListRow
          label="Gate passes"
          hint="Approve or reject early-leave requests"
          icon={<ShieldCheck size={18} color={colors.warning} />}
          right={waiting ? <Badge tone="amber">{`${waiting} waiting`}</Badge> : undefined}
          onPress={() => router.push(to("gate-passes"))}
        />
        <ListRow label="My commute" hint="Your bus, seat and stop for today" icon={<BusFront size={18} color={colors.primary} />} onPress={() => router.navigate(to("commute"))} />
        <ListRow label="Settings" hint="My bus, alerts and preferences" icon={<Settings size={18} color={colors.primary} />} onPress={() => router.navigate(to("settings"))} />
      </View>

      <Card>
        <CardHeader
          icon={<GraduationCap size={20} color={colors.primary} />}
          title="Your classes"
          info={{ text: "The classes the transport office linked to your teacher profile. Ask them if a class is missing." }}
        />
        <QueryState query={schedule} skeleton={<Skeleton lines={2} height={56} />}>
          {(d) =>
            d.classes.length === 0 ? (
              <EmptyState icon={<GraduationCap size={22} color={colors.mutedForeground} />} title="No classes yet" description="Ask the transport office to link your classes to your profile." />
            ) : (
              <View style={{ gap: SPACING.sm }}>
                {d.classes.map((c) => (
                  <View key={c.id} style={[styles.cls, { backgroundColor: colors.subtle }]}>
                    <View style={styles.flex}>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                        {c.name}
                      </Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                        {[c.course, c.section && `Section ${c.section}`].filter(Boolean).join(" · ") || "Course not set"}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>{c.studentCount} students</Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{c.activeCommuters} by bus</Text>
                    </View>
                  </View>
                ))}
              </View>
            )
          }
        </QueryState>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stats: { flexDirection: "row", gap: SPACING.md },
  cls: { flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, borderRadius: 12 },
});
