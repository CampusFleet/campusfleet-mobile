import { canUseFullScreenIntent } from "../../modules/cf-call";
import { Linking, Platform } from "react-native";
import * as Device from "expo-device";
import * as IntentLauncher from "expo-intent-launcher";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";
import { apiFetch, savePushToken } from "./auth";

export const CHANNEL_DEFAULT = "default";
export const CHANNEL_ROLL_CALL = "roll-call-ring-v1";
export const CHANNEL_SOS = "sos-alarm-v1";

const KEY_PROMPT_DISMISSED = "cf_call_alert_prompt_dismissed_v1";
const KEY_FSI_CONFIRMED = "cf_fsi_settings_confirmed_v1";
const ANDROID_PACKAGE = Constants.expoConfig?.android?.package ?? "app.campusfleet.mobile";

export interface AlertPermissionState {
  notificationsGranted: boolean;
  canAskAgain: boolean;
  isAndroid14Plus: boolean;
  fullScreenConfirmed: boolean;
  promptDismissed: boolean;
  sosBypassesDnd: boolean | null;
}

/** Same call-like vibration cadence as web RingingScreen.tsx. */
export const RING_VIBRATE = [700, 300, 700, 300, 700, 1200, 700, 300, 700, 300, 700];

export function isRingTag(tag: unknown): tag is string {
  return typeof tag === "string" && /^(sos|rollcall|busstop)-[A-Za-z0-9_-]{1,80}$/.test(tag);
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function setupChannelsAndCategories(): Promise<void> {
  if (Platform.OS === "android") {
    await Promise.all([
      Notifications.setNotificationChannelAsync(CHANNEL_DEFAULT, {
        name: "CampusFleet updates",
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 200, 150, 200],
        lightColor: "#6d28d9",
      }),
      Notifications.setNotificationChannelAsync(CHANNEL_ROLL_CALL, {
        name: "Roll call & bus arrival",
        description: "Loud phone-style alerts when your bus is departing or arriving at your stop.",
        importance: Notifications.AndroidImportance.MAX,
        sound: "cf_ring.wav",
        enableVibrate: true,
        vibrationPattern: RING_VIBRATE,
        enableLights: true,
        lightColor: "#6d28d9",
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        audioAttributes: {
          usage: Notifications.AndroidAudioUsage.NOTIFICATION_RINGTONE,
          contentType: Notifications.AndroidAudioContentType.SONIFICATION,
        },
      }),
      Notifications.setNotificationChannelAsync(CHANNEL_SOS, {
        name: "SOS emergency alarms",
        description: "Urgent driver and conductor SOS alarms for transport staff.",
        importance: Notifications.AndroidImportance.MAX,
        sound: "cf_alarm.wav",
        bypassDnd: true,
        enableVibrate: true,
        vibrationPattern: RING_VIBRATE,
        enableLights: true,
        lightColor: "#dc2626",
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        audioAttributes: {
          usage: Notifications.AndroidAudioUsage.ALARM,
          contentType: Notifications.AndroidAudioContentType.SONIFICATION,
        },
      }),
    ]);
  }

  await Promise.allSettled([
    Notifications.setNotificationCategoryAsync("ROLL_CALL", [
      { identifier: "in_bus", buttonTitle: "In bus", options: { opensAppToForeground: false } },
      { identifier: "coming", buttonTitle: "Coming", options: { opensAppToForeground: false } },
      { identifier: "not_coming", buttonTitle: "Not coming", options: { opensAppToForeground: true, isDestructive: true } },
    ]),
    Notifications.setNotificationCategoryAsync("BUS_STOP", [
      { identifier: "coming", buttonTitle: "Coming", options: { opensAppToForeground: false } },
      { identifier: "ack", buttonTitle: "Got it", options: { opensAppToForeground: false } },
    ]),
    Notifications.setNotificationCategoryAsync("SOS", [
      { identifier: "ack", buttonTitle: "Acknowledge", options: { opensAppToForeground: true, isDestructive: true } },
    ]),
  ]);
}

export async function ackRingOnServer(tag: string): Promise<void> {
  if (!isRingTag(tag) || tag === "rollcall-test") return;
  await apiFetch("/api/push/ack", {
    method: "POST",
    body: JSON.stringify({ tag }),
  }).catch(() => {});
}

export async function submitQuickRollCallAction(
  rollCallId: string,
  action: "in_bus" | "coming" | "not_coming"
): Promise<boolean> {
  try {
    const answer = action === "in_bus" ? "IN_BUS" : action === "coming" ? "COMING" : "NOT_COMING";
    // "Not coming" needs an explicit confirmation (the call screen asks first).
    const res = await apiFetch("/api/students/roll-call/answer", {
      method: "POST",
      body: JSON.stringify({ rollCallId, answer, ...(answer === "NOT_COMING" ? { confirmNotComing: true } : {}) }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function registerDeviceForPush(): Promise<{ ok: boolean; status: string }> {
  await setupChannelsAndCategories().catch(() => {});

  if (!Device.isDevice) {
    return { ok: false, status: "Push notifications require a physical phone." };
  }
  const current = await Notifications.getPermissionsAsync();
  let finalStatus = current.status;
  if (finalStatus !== "granted") {
    const req = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    finalStatus = req.status;
  }
  if (finalStatus !== "granted") {
    return { ok: false, status: "Notification permission denied." };
  }

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  try {
    const tokenRes = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const token = tokenRes.data;
    const res = await apiFetch("/api/mobile/push/register", {
      method: "POST",
      body: JSON.stringify({
        expoPushToken: token,
        platform: Platform.OS === "ios" ? "ios" : "android",
        deviceLabel: Device.modelName || Platform.OS,
      }),
    });
    if (!res.ok) return { ok: false, status: "Could not register push token with server." };
    await savePushToken(token);
    return { ok: true, status: "Push & loud alerts enabled" };
  } catch {
    return { ok: false, status: "Add EAS projectId in app.json for push tokens." };
  }
}

export async function getAlertPermissionState(): Promise<AlertPermissionState> {
  const isAndroid14Plus = Platform.OS === "android" && Number(Platform.Version) >= 34;
  const [perm, dismissedRaw, fsiRaw, sosChannel] = await Promise.all([
    Notifications.getPermissionsAsync().catch(() => null),
    SecureStore.getItemAsync(KEY_PROMPT_DISMISSED).catch(() => null),
    SecureStore.getItemAsync(KEY_FSI_CONFIRMED).catch(() => null),
    Platform.OS === "android"
      ? Notifications.getNotificationChannelAsync(CHANNEL_SOS).catch(() => null)
      : Promise.resolve(null),
  ]);

  return {
    notificationsGranted: perm?.status === "granted",
    canAskAgain: perm?.canAskAgain ?? true,
    isAndroid14Plus,
    // Real answer from Android when the native call module is in this build; else "opened the setting once".
    fullScreenConfirmed: !isAndroid14Plus || (canUseFullScreenIntent() ?? fsiRaw === "1"),
    promptDismissed: dismissedRaw === "1",
    sosBypassesDnd: sosChannel ? Boolean(sosChannel.bypassDnd) : null,
  };
}

export async function dismissCallAlertPrompt(): Promise<void> {
  await SecureStore.setItemAsync(KEY_PROMPT_DISMISSED, "1").catch(() => {});
}

export async function markFullScreenSettingsVisited(): Promise<void> {
  await SecureStore.setItemAsync(KEY_FSI_CONFIRMED, "1").catch(() => {});
}

/**
 * Opens Android 14+ "Full screen notifications" special access toggle for CampusFleet
 * so urgent Roll Call, bus departure, and SOS alerts can wake the lock screen like a call.
 */
export async function openFullScreenIntentSettings(): Promise<void> {
  if (Platform.OS === "android" && Number(Platform.Version) >= 34) {
    try {
      await markFullScreenSettingsVisited();
      await IntentLauncher.startActivityAsync(
        IntentLauncher.ActivityAction.MANAGE_APP_USE_FULL_SCREEN_INTENT,
        { data: `package:${ANDROID_PACKAGE}` }
      );
      return;
    } catch {
      /* fall through to app settings */
    }
  }
  await openAppNotificationSettings();
}

export async function openAppNotificationSettings(): Promise<void> {
  if (Platform.OS === "android") {
    try {
      await IntentLauncher.startActivityAsync(
        IntentLauncher.ActivityAction.APP_NOTIFICATION_SETTINGS,
        { extra: { "android.provider.extra.APP_PACKAGE": ANDROID_PACKAGE } }
      );
      return;
    } catch {
      /* fall through */
    }
  }
  await Linking.openSettings().catch(() => {});
}

export async function openAlertChannelSettings(channelId: string): Promise<void> {
  await setupChannelsAndCategories().catch(() => {});
  if (Platform.OS === "android") {
    try {
      await IntentLauncher.startActivityAsync(
        IntentLauncher.ActivityAction.CHANNEL_NOTIFICATION_SETTINGS,
        {
          extra: {
            "android.provider.extra.APP_PACKAGE": ANDROID_PACKAGE,
            "android.provider.extra.CHANNEL_ID": channelId,
          },
        }
      );
      return;
    } catch {
      /* fall through */
    }
  }
  await openAppNotificationSettings();
}

export async function openDndSettings(): Promise<void> {
  if (Platform.OS === "android") {
    try {
      await IntentLauncher.startActivityAsync(
        IntentLauncher.ActivityAction.NOTIFICATION_POLICY_ACCESS_SETTINGS
      );
      return;
    } catch {
      /* fall through */
    }
  }
  await Linking.openSettings().catch(() => {});
}

export async function openBatteryOptimizationSettings(): Promise<void> {
  if (Platform.OS === "android") {
    try {
      await IntentLauncher.startActivityAsync(
        IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS
      );
      return;
    } catch {
      /* fall through */
    }
  }
  await Linking.openSettings().catch(() => {});
}

/** Schedules a local 2 s test ring so users can verify the ringtone and call-style overlay. */
export async function sendTestRingNotification(): Promise<{ ok: boolean; message: string }> {
  await setupChannelsAndCategories().catch(() => {});
  const perm = await Notifications.getPermissionsAsync().catch(() => null);
  if (perm?.status !== "granted") {
    const req = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    }).catch(() => null);
    if (req?.status !== "granted") {
      return { ok: false, message: "Allow notifications first to test the ringtone." };
    }
  }

  // Real test: the server sends a bus-call push to this account's phones in 10 s (the same path as a
  // conductor's roll call, which wakes a sleeping phone). A local timer notification is delayed by Android's
  // battery saving while the screen is off, so it only proved the sound.
  const remote = await apiFetch("/api/push/test-call", { method: "POST" }).catch(() => null);
  if (remote) {
    const d = await remote.json().catch(() => ({}));
    if (remote.ok && d.success) return { ok: true, message: `Lock your phone now. It will ring in ${d.inSeconds ?? 10} seconds.` };
    if (remote.status === 429) return { ok: false, message: d.error || "One test call a minute. Try again shortly." };
  }
  // Offline: local ring only (tests sound and the call screen with the app open).
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Test bus alert",
      body: "Roll call and SOS alerts will ring like this on your phone.",
      sound: Platform.OS === "ios" ? "cf_ring.wav" : undefined,
      categoryIdentifier: "ROLL_CALL",
      priority: Notifications.AndroidNotificationPriority.MAX,
      data: {
        ring: true,
        kind: "ROLL_CALL",
        tag: "rollcall-test",
        url: "/",
      },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 2,
      channelId: Platform.OS === "android" ? CHANNEL_ROLL_CALL : undefined,
    },
  });
  return { ok: true, message: "No connection: ringing in 2 seconds (keep the app open)." };
}
