// /teacher/settings: profile, my bus, appearance, notifications, sign out.
import { Stack } from "expo-router";
import { TeacherAccountScreen } from "@/features/teacher/CommuteAndAccount";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Account" }} />
      <TeacherAccountScreen />
    </>
  );
}
