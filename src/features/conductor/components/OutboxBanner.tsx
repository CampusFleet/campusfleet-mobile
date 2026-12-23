import { StyleSheet, Text, View } from "react-native";
import { CloudOff, RefreshCw } from "lucide-react-native";
import { Alert, Button } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useAttendanceOutbox } from "@/features/crew/outbox";

/** "3 marks saved offline · Send now", and the result of the last replay (e.g. a seat that was taken meanwhile). */
export function OutboxBanner() {
  const { colors } = useTheme();
  const { events, syncing, note, sync, clearNote } = useAttendanceOutbox();
  return (
    <>
      {events.length > 0 ? (
        <View style={[styles.bar, { backgroundColor: colors.warningSoft, borderColor: colors.warningBorder }]} accessibilityRole="summary">
          <CloudOff size={18} color={colors.warning} />
          <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>
            {`${events.length} mark${events.length === 1 ? "" : "s"} saved offline. They are sent when the phone is back online.`}
          </Text>
          <Button variant="secondary" label="Send now" loading={syncing} icon={<RefreshCw size={16} color={colors.foreground} />} onPress={() => void sync()} />
        </View>
      ) : null}
      {note ? (
        <View>
          <Alert tone={note.startsWith("Not saved") ? "warning" : "success"}>{note}</Alert>
          <Button variant="ghost" label="Dismiss" onPress={clearNote} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, padding: SPACING.md, borderRadius: RADII.control, borderWidth: 1, flexWrap: "wrap" },
});
