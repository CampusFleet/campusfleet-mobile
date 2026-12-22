import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { BRAND_COLOR } from "@/lib/config";
import { useAuth } from "@/lib/auth-context";
import { useAppUpdate } from "@/lib/update-context";
import { clearUserOfflineData, loadOutbox } from "@/lib/offline-store";
import { useResponsiveLayout } from "@/lib/layout";
import { formatMb } from "@/lib/updates";

export default function ProfileScreen() {
  const router = useRouter();
  const { user, pushStatus, refreshPush, signOut } = useAuth();
  const { state: updateState, currentVersion, checkNow, retryDownload, installReady } = useAppUpdate();
  const { contentMaxWidth } = useResponsiveLayout();
  const [pendingCount, setPendingCount] = useState(0);
  const [cacheMsg, setCacheMsg] = useState<string>("Cached commute, alerts & manifest live on this device.");
  const barAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (updateState.phase === "downloading" && updateState.progress !== null) {
      Animated.timing(barAnim, {
        toValue: Math.max(0.03, Math.min(1, updateState.progress)),
        duration: 180,
        useNativeDriver: false,
      }).start();
    } else if (updateState.phase === "ready") {
      barAnim.setValue(1);
    } else {
      barAnim.setValue(0);
    }
  }, [updateState, barAnim]);

  const refreshPending = useCallback(async () => {
    if (!user?.id) return;
    const queued = await loadOutbox(user.id);
    setPendingCount(queued.length);
  }, [user?.id]);

  useEffect(() => {
    void refreshPending();
  }, [refreshPending]);

  const onClearCache = async () => {
    if (!user?.id) return;
    const doClear = async () => {
      await clearUserOfflineData(user.id);
      setPendingCount(0);
      setCacheMsg("Offline cache cleared.");
    };
    if (pendingCount > 0) {
      Alert.alert(
        "Unsynced attendance marks",
        `${pendingCount} attendance mark${pendingCount === 1 ? "" : "s"} have not synced yet. Clear them anyway?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Clear", style: "destructive", onPress: () => void doClear() },
        ]
      );
      return;
    }
    await doClear();
  };

  const onSignOutPress = async () => {
    if (pendingCount > 0) {
      Alert.alert(
        "Unsynced attendance marks",
        `${pendingCount} attendance mark${pendingCount === 1 ? "" : "s"} are still waiting to sync. Signing out clears this device's offline cache.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Sign out", style: "destructive", onPress: () => void signOut() },
        ]
      );
      return;
    }
    await signOut();
  };

  const pct =
    updateState.phase === "downloading" && updateState.progress !== null
      ? Math.round(updateState.progress * 100)
      : null;

  const progressWidth = barAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  const updateSummary = (() => {
    switch (updateState.phase) {
      case "checking":
        return "Checking GitHub Releases…";
      case "latest":
        return `Up to date (v${currentVersion})`;
      case "downloading":
        return updateState.totalBytes > 0
          ? `Downloading ${updateState.version} in background · ${pct ?? 0}% (${formatMb(updateState.bytesWritten)} / ${formatMb(updateState.totalBytes)})`
          : `Downloading ${updateState.version} in background… (${formatMb(updateState.bytesWritten)})`;
      case "ready":
        return `Update ${updateState.version} downloaded and ready to install`;
      case "error":
        return updateState.message;
      default:
        return `Version ${currentVersion}`;
    }
  })();

  return (
    <ScrollView
      contentContainerStyle={[
        styles.root,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
    >
      <View style={styles.card}>
        <Text style={styles.name}>{user?.fullName || "User"}</Text>
        <Text style={styles.email}>{user?.email}</Text>
        <View style={styles.roleBadge}>
          <Text style={styles.roleText}>{(user?.role || "student").replace(/_/g, " ")}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Quick access</Text>
        <Pressable onPress={() => router.push("/(tabs)/notifications")} style={styles.secondaryBtn}>
          <Text style={styles.secondaryText}>Alerts &amp; notifications</Text>
        </Pressable>
        {user?.role === "student" ? (
          <>
            <Pressable onPress={() => router.push("/wallet")} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>Pass &amp; wallet</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/leave-early")} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>Leave early request</Text>
            </Pressable>
          </>
        ) : user?.role === "teacher" || user?.role === "faculty" ? (
          <>
            <Pressable onPress={() => router.push("/teacher-gate-passes")} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>Gate passes</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/teacher-schedule")} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>Class schedule</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/teacher-commute")} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>My commute</Text>
            </Pressable>
          </>
        ) : user?.role === "developer" ? (
          <Pressable onPress={() => router.push("/developer-errors")} style={styles.secondaryBtn}>
            <Text style={styles.secondaryText}>Error inbox</Text>
          </Pressable>
        ) : user?.role === "transport_manager" || user?.role === "transport_admin" || user?.role === "admin" ? (
          <>
            <Pressable onPress={() => router.push("/manager-security")} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>Security alerts</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/manager-fleet")} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>Live fleet</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/manager-payments")} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>Pending fee submissions</Text>
            </Pressable>
          </>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Offline storage</Text>
        <Text style={styles.muted}>{cacheMsg}</Text>
        {pendingCount > 0 ? (
          <Text style={styles.warn}>{pendingCount} attendance mark{pendingCount === 1 ? "" : "s"} waiting to sync.</Text>
        ) : null}
        <Pressable onPress={() => void onClearCache()} style={styles.secondaryBtn}>
          <Text style={styles.secondaryText}>Clear offline cache</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Push notifications</Text>
        <Text style={styles.muted}>{pushStatus}</Text>
        <Pressable onPress={() => void refreshPush()} style={styles.secondaryBtn}>
          <Text style={styles.secondaryText}>Refresh push registration</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>App updates</Text>
        <Text style={[styles.muted, updateState.phase === "error" && styles.errText]}>{updateSummary}</Text>

        {updateState.phase === "downloading" ? (
          <View style={styles.track}>
            <Animated.View style={[styles.fill, { width: pct !== null ? progressWidth : "35%" }]} />
          </View>
        ) : null}

        {Platform.OS === "android" ? (
          updateState.phase === "ready" ? (
            <View style={styles.updateActions}>
              <Pressable onPress={() => void installReady()} style={styles.primaryBtn}>
                <Text style={styles.primaryText}>Install update {updateState.version}</Text>
              </Pressable>
              <Pressable onPress={() => void checkNow(true)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryText}>Check again</Text>
              </Pressable>
            </View>
          ) : updateState.phase === "downloading" ? (
            <View style={[styles.secondaryBtn, styles.rowBtn]}>
              <ActivityIndicator size="small" color={BRAND_COLOR} />
              <Text style={styles.secondaryText}>
                Downloading in background{pct !== null ? ` (${pct}%)` : "…"}
              </Text>
            </View>
          ) : updateState.phase === "error" && updateState.version ? (
            <Pressable onPress={() => void retryDownload()} style={styles.primaryBtn}>
              <Text style={styles.primaryText}>Retry download</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => void checkNow(true)}
              disabled={updateState.phase === "checking"}
              style={[styles.secondaryBtn, styles.rowBtn]}
            >
              {updateState.phase === "checking" ? <ActivityIndicator size="small" color={BRAND_COLOR} /> : null}
              <Text style={styles.secondaryText}>
                {updateState.phase === "checking" ? "Checking…" : "Check for updates"}
              </Text>
            </Pressable>
          )
        ) : null}
      </View>

      <Pressable onPress={() => void onSignOutPress()} style={styles.signOutBtn}>
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: 16, gap: 12, paddingBottom: 28 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    gap: 6,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  name: { fontSize: 19, fontWeight: "800", color: "#111827" },
  email: { fontSize: 14, color: "#6b7280" },
  roleBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#ede9fe",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 4,
  },
  roleText: { color: BRAND_COLOR, fontWeight: "700", fontSize: 12, textTransform: "capitalize" },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: "#111827" },
  muted: { fontSize: 13, color: "#6b7280" },
  errText: { color: "#b91c1c" },
  warn: { fontSize: 12, color: "#92400e", fontWeight: "600" },
  track: {
    height: 7,
    borderRadius: 999,
    backgroundColor: "#ede9fe",
    overflow: "hidden",
    marginTop: 4,
  },
  fill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: BRAND_COLOR,
  },
  updateActions: { gap: 8, marginTop: 4 },
  primaryBtn: {
    backgroundColor: BRAND_COLOR,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
    marginTop: 4,
  },
  primaryText: { fontSize: 14, fontWeight: "700", color: "#ffffff" },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
    marginTop: 6,
  },
  rowBtn: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  secondaryText: { fontSize: 14, fontWeight: "600", color: "#111827" },
  signOutBtn: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 8,
  },
  signOutText: { color: "#b91c1c", fontWeight: "700", fontSize: 15 },
});
