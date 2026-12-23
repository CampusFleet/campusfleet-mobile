import { useCallback, useEffect, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as SecureStore from "expo-secure-store";
import { BatteryCharging, BellRing, CheckCircle2, ChevronRight, Circle, PhoneCall, Power } from "lucide-react-native";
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
import { appVariant } from "@/lib/app-variant";
import { dismissMissedRings, findMissedRing } from "@/lib/missed-calls";
import { batteryUnrestricted, needsAutostart, openAutostartSettings, openBatterySettings, phoneMaker } from "../../modules/cf-call";

const KEY_AUTOSTART = "cf_autostart_opened";

const MAKER_NAME: Record<string, string> = {
  xiaomi: "Xiaomi", redmi: "Redmi", poco: "POCO", oppo: "OPPO", realme: "realme", oneplus: "OnePlus", vivo: "vivo",
  iqoo: "iQOO", huawei: "Huawei", honor: "Honor", asus: "ASUS", letv: "LeTV",
};

interface Steps {
  /** Staff app: the full checklist. Student/teacher: notifications, plus the fix only after a missed call. */
  staff: boolean;
  missed: boolean;
  base: AlertPermissionState;
  battery: boolean | null;
  autostartNeeded: boolean;
  autostartOpened: boolean;
}

/**
 * "Make bus calls ring when the phone is asleep".
 * - Student / teacher app (WhatsApp-like): asks only for notifications. Battery, autostart and full-screen steps
 *   appear only after a real missed call (lib/missed-calls.ts), and only those this phone still needs.
 * - Staff app: the whole checklist up front (crew on duty, driver GPS).
 * The few switches Android and some phone makers need:
 * Each step is checked for real where Android allows it (notifications, full screen, battery); autostart cannot be
 * read by any app, so it counts as done once the user opened that screen. Shown until done or "Not now".
 * WhatsApp skips this because phone makers pre-allow it; every other app has to ask once.
 */
export function CallAlertPermissionCard() {
  const { colors } = useTheme();
  const { refreshPush } = useAuth();
  const [s, setS] = useState<Steps | null>(null);

  const check = useCallback(async () => {
    const staff = appVariant() === "staff";
    const [base, opened] = await Promise.all([getAlertPermissionState(), SecureStore.getItemAsync(KEY_AUTOSTART).catch(() => null)]);
    const missed = !staff && base.notificationsGranted ? Boolean(await findMissedRing()) : false;
    setS({ staff, missed, base, battery: batteryUnrestricted(), autostartNeeded: needsAutostart(), autostartOpened: opened === "1" });
  }, []);

  useEffect(() => {
    void check();
    const sub = AppState.addEventListener("change", (st) => st === "active" && void check());
    return () => sub.remove();
  }, [check]);

  if (!s) return null;
  // Student / teacher: the fix appears after a missed call even if "Not now" was pressed before.
  if (s.staff && s.base.promptDismissed) return null;
  if (!s.staff && !s.missed && s.base.notificationsGranted) return null;
  if (!s.staff && !s.missed && s.base.promptDismissed) return null;
  const android = Platform.OS === "android";
  const extras = s.staff || s.missed;
  const steps = [
    {
      key: "notif",
      done: s.base.notificationsGranted,
      icon: BellRing,
      title: "Allow notifications",
      hint: "So calls and alerts can reach this phone.",
      run: async () => (s.base.canAskAgain ? refreshPush() : openAppNotificationSettings()),
    },
    ...(extras && android && s.base.isAndroid14Plus
      ? [{ key: "fs", done: s.base.fullScreenConfirmed, icon: PhoneCall, title: "Allow full-screen calls", hint: "Shows the call over the lock screen.", run: openFullScreenIntentSettings }]
      : []),
    ...(extras && android && s.battery !== null
      ? [{
          key: "battery",
          done: s.battery,
          icon: BatteryCharging,
          title: "Let it run in the background",
          hint: "Battery → Unrestricted (or “Don't optimise”) for CampusFleet.",
          run: async () => void openBatterySettings(),
        }]
      : []),
    ...(extras && android && s.autostartNeeded
      ? [{
          key: "autostart",
          done: s.autostartOpened,
          icon: Power,
          title: `Turn on Autostart (${MAKER_NAME[phoneMaker()] || "your phone"})`,
          hint: "Switch CampusFleet on in the list that opens. Your phone blocks new apps until you do.",
          run: async () => {
            await SecureStore.setItemAsync(KEY_AUTOSTART, "1").catch(() => {});
            openAutostartSettings();
          },
        }]
      : []),
  ];
  const left = steps.filter((x) => !x.done).length;
  if (left === 0) return null;
  const title = s.missed
    ? "You missed a call from your bus"
    : s.staff
      ? "Make bus calls ring when your phone sleeps"
      : "Turn on notifications for bus calls";
  const intro = s.missed
    ? "Your phone blocked it while the screen was off. This takes a few taps and only once."
    : null;

  return (
    <Card style={{ borderColor: colors.brandBorder, backgroundColor: colors.brandSoft }}>
      <View style={styles.header}>
        <View style={[styles.iconWrap, { backgroundColor: colors.card, borderColor: colors.brandBorder }]}>
          <PhoneCall size={20} color={colors.primary} strokeWidth={2.2} />
        </View>
        <View style={styles.titleCol}>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{title}</Text>
          <Badge tone="brand">{`${steps.length - left} of ${steps.length} done`}</Badge>
        </View>
      </View>
      {intro ? <Text style={[TYPE.body, { color: colors.foreground }]}>{intro}</Text> : null}
      <View style={{ gap: 8 }}>
        {steps.map((x) => {
          const Icon = x.icon;
          return (
            <Pressable
              key={x.key}
              disabled={x.done}
              onPress={() => void x.run().then(check)}
              accessibilityRole="button"
              accessibilityState={{ disabled: x.done, checked: x.done }}
              accessibilityLabel={`${x.title}. ${x.done ? "Done" : x.hint}`}
              style={({ pressed }) => [styles.step, { backgroundColor: pressed ? colors.subtle : colors.card, borderColor: colors.border }]}
            >
              {x.done ? <CheckCircle2 size={20} color={colors.success} /> : <Circle size={20} color={colors.mutedForeground} />}
              <Icon size={18} color={x.done ? colors.mutedForeground : colors.primary} />
              <View style={styles.titleCol}>
                <Text style={[TYPE.bodyStrong, { color: x.done ? colors.mutedForeground : colors.foreground }]}>{x.title}</Text>
                {!x.done ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{x.hint}</Text> : null}
              </View>
              {!x.done ? <ChevronRight size={18} color={colors.mutedForeground} /> : null}
            </Pressable>
          );
        })}
      </View>
      <Button
        variant="ghost"
        label="Not now"
        onPress={() =>
          void (s.missed ? dismissMissedRings() : dismissCallAlertPrompt()).then(() =>
            setS((p) => (p ? { ...p, missed: false, base: { ...p.base, promptDismissed: true } } : p))
          )
        }
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconWrap: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  titleCol: { flex: 1, minWidth: 0, gap: 2, alignItems: "flex-start" },
  step: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14, borderWidth: 1 },
});
