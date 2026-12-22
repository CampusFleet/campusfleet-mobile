import { Pressable, StyleSheet, Text, View } from "react-native";
import { BRAND_COLOR } from "@/lib/config";
import { formatSavedAgo, formatSavedTime } from "@/lib/format";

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
  if (!offline && pendingCount === 0) return null;

  const ago = formatSavedAgo(savedAt);
  const clock = formatSavedTime(savedAt);

  return (
    <View style={[styles.wrap, offline ? styles.offlineWrap : styles.pendingWrap]}>
      <View style={styles.textWrap}>
        <Text style={[styles.title, offline ? styles.offlineTitle : styles.pendingTitle]}>
          {offline ? "Offline — showing saved data" : `${pendingCount} attendance mark${pendingCount === 1 ? "" : "s"} waiting to sync`}
        </Text>
        <Text style={styles.sub}>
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
        <Pressable
          onPress={onSync}
          disabled={syncing}
          style={[styles.btn, offline ? styles.offlineBtn : styles.pendingBtn]}
        >
          <Text style={styles.btnText}>{syncing ? "Syncing…" : offline ? "Retry" : "Sync"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  offlineWrap: {
    backgroundColor: "#fffbeb",
    borderColor: "#fcd34d",
  },
  pendingWrap: {
    backgroundColor: "#f5f3ff",
    borderColor: "#c4b5fd",
  },
  textWrap: { flex: 1, gap: 2 },
  title: { fontSize: 13, fontWeight: "700" },
  offlineTitle: { color: "#92400e" },
  pendingTitle: { color: BRAND_COLOR },
  sub: { fontSize: 12, color: "#57534e" },
  btn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  offlineBtn: { backgroundColor: "#d97706" },
  pendingBtn: { backgroundColor: BRAND_COLOR },
  btnText: { color: "#ffffff", fontSize: 12, fontWeight: "700" },
});
