import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert as NativeAlert,
  Animated,
  AppState,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import {
  BatteryCharging,
  Bell,
  BellRing,
  Bug,
  CalendarDays,
  ChevronRight,
  Download,
  HardDrive,
  LogOut,
  MapPin,
  PhoneCall,
  ReceiptIndianRupee,
  RefreshCw,
  ShieldAlert,
  Siren,
  TicketCheck,
  Trash2,
  Volume2,
  Wallet,
} from "lucide-react-native";
import { Badge, Button, Card, SectionTitle, Segmented } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { formatRoleLabel, initialsOf } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { clearUserOfflineData, loadOutbox } from "@/lib/offline-store";
import {
  CHANNEL_ROLL_CALL,
  CHANNEL_SOS,
  getAlertPermissionState,
  openAlertChannelSettings,
  openAppNotificationSettings,
  openBatteryOptimizationSettings,
  openDndSettings,
  openFullScreenIntentSettings,
  sendTestRingNotification,
  type AlertPermissionState,
} from "@/lib/push";
import { useTheme, type ThemeMode } from "@/lib/theme-context";
import { useAppUpdate } from "@/lib/update-context";
import { formatMb } from "@/lib/updates";

export default function ProfileScreen() {
  const router = useRouter();
  const { colors, mode, setMode } = useTheme();
  const { user, pushStatus, refreshPush, signOut } = useAuth();
  const { state: updateState, currentVersion, checkNow, retryDownload, installReady } = useAppUpdate();
  const { contentMaxWidth } = useResponsiveLayout();
  const [pendingCount, setPendingCount] = useState(0);
  const [cacheMsg, setCacheMsg] = useState<string>("Cached commute, alerts & manifest live on this device.");
  const [alertPerm, setAlertPerm] = useState<AlertPermissionState | null>(null);
  const [testRingMsg, setTestRingMsg] = useState<string | null>(null);
  const barAnim = useRef(new Animated.Value(0)).current;

  const refreshAlertPerm = useCallback(async () => {
    setAlertPerm(await getAlertPermissionState());
  }, []);

  useEffect(() => {
    void refreshAlertPerm();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void refreshAlertPerm();
    });
    return () => sub.remove();
  }, [refreshAlertPerm]);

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
      NativeAlert.alert(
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
      NativeAlert.alert(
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
          ? `Downloading ${updateState.version} · ${pct ?? 0}% (${formatMb(updateState.bytesWritten)} / ${formatMb(updateState.totalBytes)})`
          : `Downloading ${updateState.version}… (${formatMb(updateState.bytesWritten)})`;
      case "ready":
        return `Update ${updateState.version} downloaded and ready to install`;
      case "error":
        return updateState.message;
      default:
        return `Version ${currentVersion}`;
    }
  })();

  const quickLinks = [
    { label: "Alerts & notifications", icon: Bell, onPress: () => router.push("/(tabs)/notifications") },
    ...(user?.role === "student"
      ? [
          { label: "Onboarding & Face ID", icon: TicketCheck, onPress: () => router.push("/onboarding") },
          { label: "Pass & wallet", icon: Wallet, onPress: () => router.push("/wallet") },
          { label: "Leave early request", icon: LogOut, onPress: () => router.push("/leave-early") },
        ]
      : user?.role === "teacher" || user?.role === "faculty"
        ? [
            { label: "Gate passes", icon: TicketCheck, onPress: () => router.push("/teacher-gate-passes") },
            { label: "Class schedule", icon: CalendarDays, onPress: () => router.push("/teacher-schedule") },
            { label: "My commute", icon: MapPin, onPress: () => router.push("/teacher-commute") },
          ]
        : user?.role === "developer"
          ? [{ label: "Error inbox", icon: Bug, onPress: () => router.push("/developer-errors") }]
          : user?.role === "super_admin"
            ? [
                { label: "Campuses", icon: MapPin, onPress: () => router.push("/super-admin-campuses") },
                { label: "Inter-campus trips", icon: CalendarDays, onPress: () => router.push("/super-admin-trips") },
                { label: "Accounts & roles", icon: ShieldAlert, onPress: () => router.push("/admin-users") },
              ]
            : user?.role === "transport_engineer"
              ? [
                  { label: "Hardware & transit locks", icon: ShieldAlert, onPress: () => router.push("/engineer-hardware") },
                ]
              : user?.role === "admin"
                ? [
                    { label: "Accounts & roles", icon: ShieldAlert, onPress: () => router.push("/admin-users") },
                    { label: "Zones & payroll", icon: ReceiptIndianRupee, onPress: () => router.push("/admin-zones") },
                    { label: "Campuses", icon: MapPin, onPress: () => router.push("/super-admin-campuses") },
                  ]
                : user?.role === "transport_manager" || user?.role === "transport_admin"
                  ? [
                      { label: "Security alerts", icon: ShieldAlert, onPress: () => router.push("/manager-security") },
                      { label: "Live fleet map", icon: MapPin, onPress: () => router.push("/manager-fleet") },
                      { label: "Fee submissions", icon: ReceiptIndianRupee, onPress: () => router.push("/manager-payments") },
                      ...(user.role === "transport_admin"
                        ? [
                            { label: "Accounts & roles", icon: ShieldAlert, onPress: () => router.push("/admin-users") },
                            { label: "Zones & payroll", icon: ReceiptIndianRupee, onPress: () => router.push("/admin-zones") },
                          ]
                        : []),
                    ]
                  : []),
  ];

  return (
    <ScrollView
      contentContainerStyle={[
        styles.root,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
    >
      <Card>
        <View style={styles.profileRow}>
          {user?.photoUrl ? (
            <Image source={{ uri: user.photoUrl }} style={[styles.avatar, { borderColor: colors.border }]} />
          ) : (
            <View style={[styles.avatarFallback, { backgroundColor: colors.brandSoft, borderColor: colors.brandBorder }]}>
              <Text style={[TYPE.sectionTitle, { color: colors.primary }]}>
                {initialsOf(user?.fullName)}
              </Text>
            </View>
          )}
          <View style={styles.profileMeta}>
            <Text style={[TYPE.pageTitle, { fontSize: 20, color: colors.foreground }]} numberOfLines={1}>
              {user?.fullName || "User"}
            </Text>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]} numberOfLines={1}>
              {user?.email}
            </Text>
            <View style={{ marginTop: 4 }}>
              <Badge tone="brand">{formatRoleLabel(user?.role)}</Badge>
            </View>
          </View>
        </View>
      </Card>

      <Card>
        <SectionTitle>Appearance</SectionTitle>
        <Segmented<ThemeMode>
          options={[
            { value: "system", label: "System" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
          value={mode}
          onChange={setMode}
        />
      </Card>

      <Card style={{ gap: 6 }}>
        <SectionTitle>Quick access</SectionTitle>
        {quickLinks.map((item) => (
          <Pressable
            key={item.label}
            onPress={item.onPress}
            style={({ pressed }) => [
              styles.linkRow,
              { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card },
            ]}
          >
            <item.icon size={18} color={colors.primary} />
            <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>{item.label}</Text>
            <ChevronRight size={18} color={colors.mutedForeground} />
          </Pressable>
        ))}
      </Card>

      <Card>
        <View style={styles.headerRow}>
          <HardDrive size={18} color={colors.primary} />
          <SectionTitle>Offline storage</SectionTitle>
        </View>
        <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground }]}>{cacheMsg}</Text>
        {pendingCount > 0 ? (
          <Text style={[TYPE.labelStrong, { color: colors.warning }]}>
            {pendingCount} attendance mark{pendingCount === 1 ? "" : "s"} waiting to sync.
          </Text>
        ) : null}
        <Button
          variant="secondary"
          label="Clear offline cache"
          icon={<Trash2 size={16} color={colors.foreground} />}
          onPress={() => void onClearCache()}
        />
      </Card>

      <Card style={{ gap: 8 }}>
        <View style={styles.headerRow}>
          <BellRing size={18} color={colors.primary} />
          <SectionTitle>Call-style &amp; loud alerts</SectionTitle>
          {alertPerm ? (
            <View style={{ marginLeft: "auto" }}>
              <Badge tone={alertPerm.notificationsGranted ? "green" : "amber"}>
                {alertPerm.notificationsGranted ? "Allowed" : "Action needed"}
              </Badge>
            </View>
          ) : null}
        </View>
        <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground }]}>{pushStatus}</Text>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
          {Platform.OS === "android"
            ? "Android uses full-screen alert access (not phone-call permission) to wake your screen and ring for Roll Call, bus alerts, and SOS."
            : "iOS delivers Roll Call, bus alerts, and SOS as time-sensitive alerts when notifications are enabled."}
        </Text>

        {Platform.OS === "android" ? (
          <View style={{ gap: 6 }}>
            <Pressable
              onPress={() => void openFullScreenIntentSettings().then(refreshAlertPerm)}
              style={({ pressed }) => [
                styles.linkRow,
                { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card },
              ]}
            >
              <PhoneCall size={18} color={colors.primary} />
              <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>
                Full-screen call alerts
              </Text>
              <ChevronRight size={18} color={colors.mutedForeground} />
            </Pressable>

            <Pressable
              onPress={() => void openAlertChannelSettings(CHANNEL_ROLL_CALL)}
              style={({ pressed }) => [
                styles.linkRow,
                { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card },
              ]}
            >
              <Volume2 size={18} color={colors.primary} />
              <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>
                Roll call &amp; bus ringtone
              </Text>
              <ChevronRight size={18} color={colors.mutedForeground} />
            </Pressable>

            <Pressable
              onPress={() => void openAlertChannelSettings(CHANNEL_SOS)}
              style={({ pressed }) => [
                styles.linkRow,
                { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card },
              ]}
            >
              <Siren size={18} color={colors.danger} />
              <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>
                SOS alarm sound &amp; DND
              </Text>
              <ChevronRight size={18} color={colors.mutedForeground} />
            </Pressable>

            <Pressable
              onPress={() => void openDndSettings()}
              style={({ pressed }) => [
                styles.linkRow,
                { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card },
              ]}
            >
              <ShieldAlert size={18} color={colors.warning} />
              <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>
                Do Not Disturb access
              </Text>
              <ChevronRight size={18} color={colors.mutedForeground} />
            </Pressable>

            <Pressable
              onPress={() => void openBatteryOptimizationSettings()}
              style={({ pressed }) => [
                styles.linkRow,
                { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card },
              ]}
            >
              <BatteryCharging size={18} color={colors.primary} />
              <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>
                Unrestricted battery
              </Text>
              <ChevronRight size={18} color={colors.mutedForeground} />
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => void openAppNotificationSettings()}
            style={({ pressed }) => [
              styles.linkRow,
              { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card },
            ]}
          >
            <Bell size={18} color={colors.primary} />
            <Text style={[TYPE.bodyStrong, { flex: 1, color: colors.foreground }]}>
              Open notification settings
            </Text>
            <ChevronRight size={18} color={colors.mutedForeground} />
          </Pressable>
        )}

        <Button
          variant="secondary"
          label="Refresh push registration"
          icon={<RefreshCw size={16} color={colors.foreground} />}
          onPress={() => void refreshPush().then(refreshAlertPerm)}
        />
        <Button
          variant="primary"
          label="Test ringtone (2s)"
          icon={<PhoneCall size={16} color={colors.primaryForeground} />}
          onPress={() => {
            void sendTestRingNotification().then((res) => setTestRingMsg(res.message));
          }}
        />
        {testRingMsg ? (
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{testRingMsg}</Text>
        ) : null}
      </Card>

      <Card>
        <View style={styles.headerRow}>
          <Download size={18} color={colors.primary} />
          <SectionTitle>App updates</SectionTitle>
        </View>
        <Text
          style={[
            TYPE.body,
            { fontSize: 13, color: updateState.phase === "error" ? colors.danger : colors.mutedForeground },
          ]}
        >
          {updateSummary}
        </Text>

        {updateState.phase === "downloading" ? (
          <View style={[styles.track, { backgroundColor: colors.brandSoft }]}>
            <Animated.View
              style={[
                styles.fill,
                { backgroundColor: colors.primary, width: pct !== null ? progressWidth : "35%" },
              ]}
            />
          </View>
        ) : null}

        {Platform.OS === "android" ? (
          updateState.phase === "ready" ? (
            <View style={{ gap: 8 }}>
              <Button variant="primary" label={`Install update ${updateState.version}`} onPress={() => void installReady()} />
              <Button variant="secondary" label="Check again" onPress={() => void checkNow(true)} />
            </View>
          ) : updateState.phase === "downloading" ? (
            <View style={[styles.downloadingRow, { borderColor: colors.border, backgroundColor: colors.subtle }]}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
                Downloading in background{pct !== null ? ` (${pct}%)` : "…"}
              </Text>
            </View>
          ) : updateState.phase === "error" && updateState.version ? (
            <Button variant="primary" label="Retry download" onPress={() => void retryDownload()} />
          ) : (
            <Button
              variant="secondary"
              loading={updateState.phase === "checking"}
              label={updateState.phase === "checking" ? "Checking…" : "Check for updates"}
              onPress={() => void checkNow(true)}
            />
          )
        ) : null}
      </Card>

      <Button
        variant="danger"
        size="lg"
        block
        label="Sign out"
        icon={<LogOut size={18} color={colors.danger} />}
        onPress={() => void onSignOutPress()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: 16, gap: 12, paddingBottom: 32 },
  profileRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: { width: 56, height: 56, borderRadius: 28, borderWidth: 1 },
  avatarFallback: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  profileMeta: { flex: 1, minWidth: 0, gap: 2 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: RADII.control,
    borderWidth: 1,
  },
  track: {
    height: 7,
    borderRadius: 999,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: 999,
  },
  downloadingRow: {
    minHeight: 44,
    borderRadius: RADII.control,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
});
