// Phase 0: the Gemini-built screen, until this role's phase rebuilds it (docs: campusFleet/docs/NATIVE_APPS.md).
import { Stack } from "expo-router";
import Screen from "@/legacy/screens/teacher-schedule";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Class schedule" }} />
      <Screen />
    </>
  );
}
