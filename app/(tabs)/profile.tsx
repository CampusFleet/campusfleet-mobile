import { useCallback, useEffect, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { BRAND_COLOR } from "@/lib/config";
import { useAuth } from "@/lib/auth-context";
import { clearUserOfflineData, loadOutbox } from "@/lib/offline-store";
import { useResponsiveLayout } from "@/lib/layout";
import { checkForUpdate, currentVersion, installUpdate } from "@/lib/updates";

export default function ProfileScreen() {
  const { user, pushStatus, refreshPush, signOut } = useAuth();
  const { contentMaxWidth } = useResponsiveLayout();
  const [updateMsg, setUpdateMsg] = useState<string>(`Version ${currentVersion}`);
  const [updateUrl, setUpdateUrl] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [cacheMsg, setCacheMsg] = useState<string>("Cached commute, alerts & manifest live on this device.");

  const refreshPending = useCallback(async () => {
    if (!user?.id) return;
    const queued = await loadOutbox(user.id);
    setPendingCount(queued.length);
  }, [user?.id]);

  useEffect(() => {
    void refreshPending();
  }, [refreshPending]);

  const onCheckUpdate = async () => {
    setChecking(true);
    setUpdateUrl(null);
    const res = await checkForUpdate();
    if (res.status === "latest") setUpdateMsg(`Up to date (v${currentVersion})`);
    else if (res.status === "available") {
      setUpdateMsg(`Update ${res.version} available`);
      setUpdateUrl(res.apkUrl);
    } else setUpdateMsg(res.message);
    setChecking(false);
  };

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
        <Text style={styles.muted}>{updateMsg}</Text>
        {Platform.OS === "android" && (
          <Pressable
            onPress={() => void (updateUrl ? installUpdate(updateUrl) : onCheckUpdate())}
            disabled={checking}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryText}>
              {updateUrl ? "Download & install update" : checking ? "Checking…" : "Check for updates"}
            </Text>
          </Pressable>
        )}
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
  warn: { fontSize: 12, color: "#92400e", fontWeight: "600" },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
    marginTop: 6,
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
