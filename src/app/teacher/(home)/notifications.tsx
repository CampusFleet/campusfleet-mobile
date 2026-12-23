// /teacher/notifications: alerts for students and teachers (commuter audience).
import { Stack } from "expo-router";
import { NotificationsScreen } from "@/features/shared/NotificationsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Alerts" }} />
      <NotificationsScreen audience="commuter" />
    </>
  );
}
