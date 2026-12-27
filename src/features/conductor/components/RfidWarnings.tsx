/**
 * Amber card at the top of the conductor manifest: an RFID card was tapped again on this trip, so the conductor
 * checks the student's ID card (platform docs/STUDENT_TRUST.md "Screens"). Nothing shows while loading, on errors
 * or when there are no open warnings. "Doesn't match" asks first; it counts against the student.
 */
import { useState } from "react";
import { Alert as RNAlert, StyleSheet, Text, View } from "react-native";
import { CreditCard } from "lucide-react-native";
import { Badge, Button } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { Avatar } from "@/features/crew/components/Avatar";
import { toast } from "@/features/crew/components/Toast";
import { RFID_WARNING_COPY as C, tapLine, useAnswerRfidWarning, useRfidWarnings, warningSubLine, type RfidAnswer, type RfidWarning } from "../rfidWarnings";

export function RfidWarnings({ busId }: { busId: number }) {
  const { colors } = useTheme();
  const warnings = useRfidWarnings(busId);
  const answer = useAnswerRfidWarning(busId);
  const [busy, setBusy] = useState<string | null>(null);
  const list = warnings.data ?? [];
  if (list.length === 0) return null;
  const send = (w: RfidWarning, result: RfidAnswer) => {
    setBusy(w.flagId);
    answer.mutate(
      { flagId: w.flagId, result },
      {
        onSuccess: () => toast(result === "match" ? `${w.fullName || "Student"}: ID card checked` : `${w.fullName || "Student"}: noted as not matching`, result === "match" ? "success" : "info"),
        onError: (e) => toast(e instanceof Error ? e.message : "Could not save the answer.", "error"),
        onSettled: () => setBusy(null),
      }
    );
  };
  const askMismatch = (w: RfidWarning) =>
    RNAlert.alert(C.confirmTitle, C.confirmBody, [
      { text: C.cancel, style: "cancel" },
      { text: C.confirmYes, style: "destructive", onPress: () => send(w, "mismatch") },
    ]);
  return (
    <View accessibilityRole="alert" testID="rfid-warnings" style={[styles.card, { backgroundColor: colors.warningSoft, borderColor: colors.warningBorder }]}>
      <View style={styles.head}>
        <CreditCard size={18} color={colors.warning} />
        <Text accessibilityRole="header" style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{C.title}</Text>
        {list.length > 1 ? <Badge tone="amber">{String(list.length)}</Badge> : null}
      </View>
      <Text style={[TYPE.label, { color: colors.foreground }]}>{C.hint}</Text>
      {list.map((w) => (
        <View key={w.flagId} style={[styles.row, { backgroundColor: colors.card, borderColor: colors.warningBorder }]}>
          <View style={styles.top}>
            <Avatar url={w.photoUrl} name={w.fullName || C.noName} size={56} warnMissing />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>{w.fullName || C.noName}</Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>{warningSubLine(w)}</Text>
              <Text style={[TYPE.labelStrong, { color: colors.warning }]} numberOfLines={1}>{tapLine(w)}</Text>
            </View>
          </View>
          <View style={styles.actions}>
            <Button variant="success" style={{ flex: 1 }} label={C.match} loading={busy === w.flagId} disabled={busy != null} onPress={() => send(w, "match")} />
            <Button variant="danger" style={{ flex: 1 }} label={C.mismatch} disabled={busy != null} onPress={() => askMismatch(w)} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: RADII.card, padding: SPACING.md, gap: SPACING.sm },
  head: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  row: { borderWidth: 1, borderRadius: RADII.control, padding: SPACING.sm, gap: SPACING.sm },
  top: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
  actions: { flexDirection: "row", gap: SPACING.sm },
});
