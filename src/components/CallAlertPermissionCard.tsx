import { useCallback, useEffect, useState } from "react";
import { AppState, Platform, StyleSheet, Text, View } from "react-native";
import { BellRing, ShieldCheck } from "lucide-react-native";
import { Badge, Button, Card } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import {
  dismissCallAlertPrompt,
  getAlertPermissionState,
  openAppNotificationSettings,
  openFullScreenIntentSettings,
  type AlertPermissionState,
} from "@/lib/push";
import { useTheme } from "@/lib/theme-context";

/**
 * One-time prompt card on Home/Duty screens asking for notification + Android 14+
 * full-screen alert access so Roll Call, bus alerts, and SOS ring loud even when locked.
 */
export function CallAlertPermissionCard() {
  const { colors } = useTheme();
  const { refreshPush } = useAuth();
  const [state, setState] = useState<AlertPermissionState | null>(null);
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    const next = await getAlertPermissionState();
    setState(next);
  }, []);

  useEffect(() => {
    void check();
    const sub = AppState.addEventListener("change", (appState) => {
      if (appState === "active") void check();
    });
    return () => sub.remove();
  }, [check]);

  if (!state || state.promptDismissed) return null;
  const needsNotif = !state.notificationsGranted;
  const needsFullScreen = state.isAndroid14Plus && !state.fullScreenConfirmed;
  if (!needsNotif && !needsFullScreen) return null;

  const onAllowNotifications = async () => {
    setBusy(true);
    try {
      if (state.canAskAgain) {
        await refreshPush();
      } else {
        await openAppNotificationSettings();
      }
      await check();
    } finally {
      setBusy(false);
    }
  };

  const onAllowFullScreen = async () => {
    setBusy(true);
    try {
      await openFullScreenIntentSettings();
      await check();
    } finally {
      setBusy(false);
    }
  };

  const onDismiss = async () => {
    await dismissCallAlertPrompt();
    setState((prev) => (prev ? { ...prev, promptDismissed: true } : null));
  };

  return (
    <Card style={{ borderColor: colors.brandBorder, backgroundColor: colors.brandSoft }}>
      <View style={styles.header}>
        <View style={[styles.iconWrap, { backgroundColor: colors.card, borderColor: colors.brandBorder }]}>
          <BellRing size={20} color={colors.primary} strokeWidth={2.2} />
        </View>
        <View style={styles.titleCol}>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>
            Allow call-style bus alerts
          </Text>
          <Badge tone="brand">
            {needsNotif ? "Step 1 of 2" : "Recommended"}
          </Badge>
        </View>
      </View>

      <Text style={[TYPE.body, { fontSize: 13, color: colors.foreground }]}>
        {Platform.OS === "android"
          ? "Turn on notifications and full-screen alerts so urgent Roll Call, bus departure, and SOS alarms ring loud even when your phone is locked."
          : "Turn on notifications so urgent Roll Call, bus departure, and SOS alerts break through as time-sensitive alerts."}
      </Text>

      <View style={styles.actions}>
        {needsNotif ? (
          <Button
            variant="primary"
            loading={busy}
            label={state.canAskAgain ? "Allow notifications" : "Open notification settings"}
            onPress={() => void onAllowNotifications()}
          />
        ) : null}

        {needsFullScreen ? (
          <Button
            variant={needsNotif ? "secondary" : "primary"}
            loading={busy && !needsNotif}
            label="Allow full-screen alerts"
            icon={<ShieldCheck size={17} color={needsNotif ? colors.foreground : colors.primaryForeground} />}
            onPress={() => void onAllowFullScreen()}
          />
        ) : null}

        <Button
          variant="ghost"
          label="Not now"
          onPress={() => void onDismiss()}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  titleCol: { flex: 1, minWidth: 0, gap: 4, alignItems: "flex-start" },
  actions: { gap: 8, marginTop: 2 },
});
