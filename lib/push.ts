import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { apiFetch, savePushToken } from "./auth";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerDeviceForPush(): Promise<{ ok: boolean; status: string }> {
  if (!Device.isDevice) {
    return { ok: false, status: "Push notifications require a physical phone." };
  }
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "CampusFleet alerts",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 150, 200],
      lightColor: "#6d28d9",
    });
  }
  const current = await Notifications.getPermissionsAsync();
  let finalStatus = current.status;
  if (finalStatus !== "granted") {
    const req = await Notifications.requestPermissionsAsync();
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
    return { ok: true, status: "Push alerts enabled" };
  } catch {
    return { ok: false, status: "Add EAS projectId in app.json for push tokens." };
  }
}
