// /portal/settings: profile, commute settings, appearance, notifications, sign out.
import { Stack } from "expo-router";
import { StudentAccountScreen } from "@/features/student/AccountScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Account" }} />
      <StudentAccountScreen />
    </>
  );
}
