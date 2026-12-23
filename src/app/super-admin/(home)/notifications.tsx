// Alerts for staff (dispatch, security, hardware and system updates).
import { Stack } from "expo-router";
import { NotificationsScreen } from "@/features/shared/NotificationsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Alerts" }} />
      <NotificationsScreen audience="staff" />
    </>
  );
}
