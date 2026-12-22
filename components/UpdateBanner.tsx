import { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BRAND_COLOR } from "@/lib/config";
import { useAppUpdate } from "@/lib/update-context";
import { formatMb } from "@/lib/updates";

/**
 * Top bar showing background APK download progress in real time, then a one-tap
 * "Install now" button as soon as the APK finishes downloading.
 */
export function UpdateBanner() {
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

  return (
    <SafeAreaView edges={["top"]} style={styles.safe}>
      <View style={styles.wrap}>
        {state.phase === "downloading" ? (
          <>
            <View style={styles.row}>
              <ActivityIndicator size="small" color={BRAND_COLOR} />
              <View style={styles.copy}>
                <Text style={styles.title} numberOfLines={1}>
                  Downloading update {state.version}… {pct !== null ? `${pct}%` : ""}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {state.totalBytes > 0
                    ? `${formatMb(state.bytesWritten)} / ${formatMb(state.totalBytes)}`
                    : formatMb(state.bytesWritten)}
                </Text>
              </View>
              <Pressable onPress={dismissBanner} style={styles.dismiss}>
                <Text style={styles.dismissText}>Hide</Text>
              </Pressable>
            </View>
            <View style={styles.track}>
              <Animated.View style={[styles.fill, { width: pct !== null ? progressWidth : "35%" }]} />
            </View>
          </>
        ) : state.phase === "ready" ? (
          <View style={styles.row}>
            <View style={styles.copy}>
              <Text style={styles.title} numberOfLines={1}>
                Update {state.version} ready to install
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                Downloaded in background · Tap Install when ready
              </Text>
            </View>
            <Pressable onPress={() => void installReady()} style={styles.primary}>
              <Text style={styles.primaryText}>Install</Text>
            </Pressable>
            <Pressable onPress={dismissBanner} style={styles.dismiss}>
              <Text style={styles.dismissText}>Later</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.row}>
            <View style={styles.copy}>
              <Text style={[styles.title, styles.errTitle]} numberOfLines={1}>
                Update {state.version} download failed
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                {state.message}
              </Text>
            </View>
            <Pressable onPress={() => void retryDownload()} style={styles.primary}>
              <Text style={styles.primaryText}>Retry</Text>
            </Pressable>
            <Pressable onPress={dismissBanner} style={styles.dismiss}>
              <Text style={styles.dismissText}>Hide</Text>
            </Pressable>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: "#ede9fe" },
  wrap: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#c4b5fd",
    backgroundColor: "#ede9fe",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  copy: { flex: 1, gap: 1 },
  title: { color: "#4c1d95", fontSize: 13, fontWeight: "700" },
  errTitle: { color: "#991b1b" },
  sub: { color: "#5b21b6", fontSize: 11 },
  track: {
    height: 5,
    borderRadius: 999,
    backgroundColor: "#ddd6fe",
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: BRAND_COLOR,
  },
  primary: {
    backgroundColor: BRAND_COLOR,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  primaryText: { color: "#ffffff", fontSize: 12, fontWeight: "700" },
  dismiss: { paddingHorizontal: 6, paddingVertical: 6 },
  dismissText: { color: "#5b21b6", fontSize: 12, fontWeight: "600" },
});
