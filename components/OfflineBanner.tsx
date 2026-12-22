import { StyleSheet, Text, View } from "react-native";
import { CloudOff, RefreshCw } from "lucide-react-native";
import { Button } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { formatSavedAgo, formatSavedTime } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";

export function OfflineBanner({
  offline,
  savedAt,
  pendingCount = 0,
  syncing = false,
  onSync,
}: {
  offline: boolean;
  savedAt: string | null;
  pendingCount?: number;
  syncing?: boolean;
  onSync?: () => void;
}) {
  const { colors } = useTheme();
  if (!offline && pendingCount === 0) return null;

  const ago = formatSavedAgo(savedAt);
  const clock = formatSavedTime(savedAt);

  const bg = offline ? colors.warningSoft : colors.brandSoft;
  const border = offline ? colors.warningBorder : colors.brandBorder;
  const fg = offline ? colors.warning : colors.brandText;

  return (
    <View style={[styles.wrap, { backgroundColor: bg, borderColor: border }]}>
      <CloudOff size={18} color={fg} />
      <View style={styles.textWrap}>
        <Text style={[TYPE.bodyStrong, { fontSize: 13, color: fg }]}>
          {offline
            ? "Offline — showing saved data"
            : `${pendingCount} attendance mark${pendingCount === 1 ? "" : "s"} waiting to sync`}
        </Text>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
          {offline
            ? [
                ago ? `Saved ${ago}${clock ? ` (${clock})` : ""}` : "No saved copy yet",
                pendingCount > 0 ? `${pendingCount} queued to upload` : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : "Tap sync when signal is steady."}
        </Text>
      </View>

      {onSync ? (
        <Button
          variant="secondary"
          loading={syncing}
          onPress={onSync}
          label={syncing ? "Syncing" : offline ? "Retry" : "Sync"}
          icon={!syncing ? <RefreshCw size={14} color={colors.foreground} /> : undefined}
          style={{ paddingHorizontal: 12 }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: RADII.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  textWrap: { flex: 1, gap: 2, minWidth: 0 },
});
