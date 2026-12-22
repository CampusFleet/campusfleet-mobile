import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { apiFetch, savePushToken } from "./auth";

export const CHANNEL_DEFAULT = "default";
export const CHANNEL_ROLL_CALL = "roll-call-ring-v1";
export const CHANNEL_SOS = "sos-alarm-v1";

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
  if (!isRingTag(tag)) return;
  await apiFetch("/api/push/ack", {
    method: "POST",
    body: JSON.stringify({ tag }),
  }).catch(() => {});
}

export async function submitQuickRollCallAction(
  rollCallId: string,
  action: "in_bus" | "coming"
): Promise<boolean> {
  try {
    const answer = action === "in_bus" ? "IN_BUS" : "COMING";
    const res = await apiFetch("/api/students/roll-call/answer", {
      method: "POST",
      body: JSON.stringify({ rollCallId, answer }),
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
