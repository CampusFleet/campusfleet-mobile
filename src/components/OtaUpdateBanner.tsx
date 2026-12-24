/**
 * Over-the-air update downloaded in the background (expo-updates, our /api/ota/manifest): offer a restart so the
 * new version runs now instead of on the next launch. Never restarts on its own (could interrupt a scan or a call).
 */
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Updates from "expo-updates";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RADII, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";

export function OtaUpdateBanner() {
  const { isUpdatePending } = Updates.useUpdates();
  const { colors } = useTheme();
  const { top } = useSafeAreaInsets();
  if (!Updates.isEnabled || !isUpdatePending) return null;
  return (
    <View style={[styles.wrap, { top: top + 8 }]} pointerEvents="box-none">
      <View style={[styles.bar, { backgroundColor: colors.foreground }]}>
        <Text style={[TYPE.bodyStrong, styles.flex, { color: colors.background }]}>An update to CampusFleet is ready.</Text>
        <Pressable accessibilityRole="button" onPress={() => void Updates.reloadAsync()} style={[styles.btn, { backgroundColor: colors.primary }]}>
          <Text style={[TYPE.bodyStrong, { color: colors.primaryForeground }]}>Restart</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** "Version 1.0.30 · update 3f2a91c4" (or "· built in") for the About card and support. */
export function runningUpdateLabel(): string {
  if (!Updates.isEnabled) return "";
  return Updates.isEmbeddedLaunch || !Updates.updateId ? " · built in" : ` · update ${Updates.updateId.slice(0, 8)}`;
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 12, right: 12, zIndex: 50 },
  bar: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: RADII.card, paddingLeft: 16, paddingRight: 8, paddingVertical: 8 },
  flex: { flex: 1, minWidth: 0 },
  btn: { minHeight: 44, paddingHorizontal: 16, borderRadius: RADII.control, alignItems: "center", justifyContent: "center" },
});
