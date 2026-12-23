import { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useAppUpdate } from "@/lib/update-context";
import { formatMb } from "@/lib/updates";

/**
 * Top bar showing background APK download progress in real time, then a one-tap
 * "Install" button as soon as the APK finishes downloading.
 */
export function UpdateBanner() {
  const { colors } = useTheme();
  const { state, bannerDismissed, dismissBanner, installReady, retryDownload } = useAppUpdate();
  const barAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (state.phase === "downloading" && state.progress !== null) {
      Animated.timing(barAnim, {
        toValue: Math.max(0.03, Math.min(1, state.progress)),
        duration: 180,
        useNativeDriver: false,
      }).start();
    } else if (state.phase === "ready") {
      barAnim.setValue(1);
    }
  }, [state, barAnim]);

  if (Platform.OS !== "android" || bannerDismissed) return null;
  if (state.phase !== "downloading" && state.phase !== "ready" && !(state.phase === "error" && state.version)) {
    return null;
  }

  const pct =
    state.phase === "downloading" && state.progress !== null
      ? Math.round(state.progress * 100)
      : null;

  const progressWidth = barAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  const isErr = state.phase === "error";
  const bg = isErr ? colors.dangerSoft : colors.brandSoft;
  const border = isErr ? colors.dangerBorder : colors.brandBorder;
  const titleColor = isErr ? colors.danger : colors.brandText;

  return (
    <SafeAreaView edges={["top"]} style={{ backgroundColor: bg }}>
      <View style={[styles.wrap, { backgroundColor: bg, borderBottomColor: border }]}>
        {state.phase === "downloading" ? (
          <>
            <View style={styles.row}>
              <ActivityIndicator size="small" color={colors.primary} />
              <View style={styles.copy}>
                <Text style={[TYPE.bodyStrong, { fontSize: 13, color: titleColor }]} numberOfLines={1}>
                  Downloading update {state.version}… {pct !== null ? `${pct}%` : ""}
                </Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                  {state.totalBytes > 0
                    ? `${formatMb(state.bytesWritten)} / ${formatMb(state.totalBytes)}`
                    : formatMb(state.bytesWritten)}
                </Text>
              </View>
              <Pressable onPress={dismissBanner} style={styles.dismiss}>
                <Text style={[TYPE.labelStrong, { color: titleColor }]}>Hide</Text>
              </Pressable>
            </View>
            <View style={[styles.track, { backgroundColor: colors.border }]}>
              <Animated.View
                style={[styles.fill, { backgroundColor: colors.primary, width: pct !== null ? progressWidth : "35%" }]}
              />
            </View>
          </>
        ) : state.phase === "ready" ? (
          <View style={styles.row}>
            <View style={styles.copy}>
              <Text style={[TYPE.bodyStrong, { fontSize: 13, color: titleColor }]} numberOfLines={1}>
                Update {state.version} ready to install
              </Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                Downloaded in background · Tap Install when ready
              </Text>
            </View>
            <Pressable
              onPress={() => void installReady()}
              style={[styles.primary, { backgroundColor: colors.primary }]}
            >
              <Text style={[TYPE.labelStrong, { color: colors.primaryForeground }]}>Install</Text>
            </Pressable>
            <Pressable onPress={dismissBanner} style={styles.dismiss}>
              <Text style={[TYPE.labelStrong, { color: titleColor }]}>Later</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.row}>
            <View style={styles.copy}>
              <Text style={[TYPE.bodyStrong, { fontSize: 13, color: titleColor }]} numberOfLines={1}>
                Update {state.version} download failed
              </Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                {state.message}
              </Text>
            </View>
            <Pressable
              onPress={() => void retryDownload()}
              style={[styles.primary, { backgroundColor: colors.primary }]}
            >
              <Text style={[TYPE.labelStrong, { color: colors.primaryForeground }]}>Retry</Text>
            </Pressable>
            <Pressable onPress={dismissBanner} style={styles.dismiss}>
              <Text style={[TYPE.labelStrong, { color: titleColor }]}>Hide</Text>
            </Pressable>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 7,
    borderBottomWidth: 1,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  copy: { flex: 1, gap: 1, minWidth: 0 },
  track: {
    height: 5,
    borderRadius: 999,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: 999,
  },
  primary: {
    minHeight: 36,
    borderRadius: 9,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  dismiss: {
    minHeight: 36,
    paddingHorizontal: 8,
    justifyContent: "center",
  },
});
