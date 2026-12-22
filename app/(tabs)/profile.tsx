import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { BRAND_COLOR } from "@/lib/config";
import { useAuth } from "@/lib/auth-context";
import { checkForUpdate, currentVersion, installUpdate } from "@/lib/updates";

export default function ProfileScreen() {
  const { user, pushStatus, refreshPush, signOut } = useAuth();
  const [updateMsg, setUpdateMsg] = useState<string>(`Version ${currentVersion}`);
  const [updateUrl, setUpdateUrl] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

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

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <Text style={styles.name}>{user?.fullName || "User"}</Text>
        <Text style={styles.email}>{user?.email}</Text>
        <View style={styles.roleBadge}>
          <Text style={styles.roleText}>{(user?.role || "student").replace(/_/g, " ")}</Text>
        </View>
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

      <Pressable onPress={() => void signOut()} style={styles.signOutBtn}>
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 16, gap: 12 },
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
