/** Small building blocks shared by conductor and driver screens. */
import { Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { BusFront, Phone } from "lucide-react-native";
import { Alert, Card, EmptyState, IconButton, Stat } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { hhmm } from "../derive";
import type { CrewDuty, DutyTrip } from "../schemas";

/**
 * Read-only strip of today's runs. The current run is chosen on the server (running → next not ended → last)
 * and moves on when a run ends; crew cannot switch runs.
 */
export function TodayRuns({ trips, currentId }: { trips: DutyTrip[]; currentId: string | null | undefined }) {
  const { colors } = useTheme();
  if (trips.length < 2) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} accessibilityLabel="Today's runs">
      {trips.map((t) => {
        const now = t.id === currentId;
        const done = t.status === "COMPLETED";
        const label = `${t.shift?.startTime ? `${hhmm(t.shift.startTime)} ` : ""}${t.shift?.name || "Run"}${now ? " · now" : done ? " · done" : ""}`;
        return (
          <View
            key={t.id}
            accessibilityLabel={label}
            style={[
              styles.run,
              now
                ? { backgroundColor: colors.primary, borderColor: colors.primary }
                : { backgroundColor: done ? colors.subtle : colors.card, borderColor: colors.border },
            ]}
          >
            <Text
              style={[
                TYPE.labelStrong,
                { color: now ? colors.primaryForeground : done ? colors.mutedForeground : colors.foreground, textDecorationLine: done ? "line-through" : "none" },
              ]}
            >
              {label}
            </Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

export function PastStopAlerts({ alerts }: { alerts: CrewDuty["pastStopAlerts"] }) {
  if (!alerts.length) return null;
  return (
    <Alert tone="warning" title={`${alerts.length} student(s) still on board past their stop`}>
      {alerts.map((a) => `${a.fullName}: drop at ${a.expectedStopName}, now at ${a.currentStopName}`).join("\n")}
    </Alert>
  );
}

/** Shown when no run is assigned today (same words as the web portal). */
export function NoTrip({ duty, role, what }: { duty: CrewDuty | null | undefined; role: "conductor" | "driver"; what?: string }) {
  const { colors } = useTheme();
  return (
    <Card>
      <EmptyState
        icon={<BusFront size={24} color={colors.mutedForeground} />}
        title={what ? "No trip right now" : "No trip assigned today"}
        description={
          what
            ? what
            : duty?.me.staffId
              ? "The transport manager has not assigned you to a bus for today."
              : `Your login is not linked to a ${role} profile yet. Ask the transport office to link it.`
        }
      />
    </Card>
  );
}

export function CallButton({ phone, name }: { phone: string | null | undefined; name: string }) {
  const { colors } = useTheme();
  if (!phone) return null;
  return (
    <IconButton
      label={`Call ${name}`}
      icon={<Phone size={18} color={colors.success} />}
      onPress={() => void Linking.openURL(`tel:${phone.replace(/[^0-9+]/g, "")}`)}
    />
  );
}

/** Stats in rows of 2 on phones, all in one row from 600 pt wide. */
export function StatGrid({ items }: { items: { label: string; value: string | number; tone?: "default" | "primary" | "success" | "warning" | "danger" }[] }) {
  const { width } = useWindowDimensions();
  const perRow = width >= 600 ? items.length : 2;
  const rows: (typeof items)[] = [];
  for (let i = 0; i < items.length; i += perRow) rows.push(items.slice(i, i + perRow));
  return (
    <View style={{ gap: SPACING.sm }}>
      {rows.map((row, i) => (
        <View key={i} style={styles.statRow}>
          {row.map((s) => (
            <Stat key={s.label} label={s.label} value={s.value} tone={s.tone} />
          ))}
          {row.length < perRow ? <View style={{ flex: perRow - row.length }} /> : null}
        </View>
      ))}
    </View>
  );
}

/** Thin progress bar with a text label (never colour alone). */
export function LoadBar({ pct, label }: { pct: number; label: string }) {
  const { colors } = useTheme();
  const fg = pct >= 90 ? colors.danger : pct >= 70 ? colors.warning : colors.success;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: pct }}>
      <View style={[styles.barTrack, { backgroundColor: colors.subtle }]}>
        <View style={{ width: `${Math.min(100, Math.max(0, pct))}%`, height: "100%", backgroundColor: fg, borderRadius: 4 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  run: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADII.control, borderWidth: 1, minHeight: 36, justifyContent: "center" },
  statRow: { flexDirection: "row", gap: SPACING.sm },
  barTrack: { height: 8, borderRadius: 4, overflow: "hidden" },
});
