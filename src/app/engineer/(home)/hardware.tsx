// Phase 0: the Gemini-built screen, until this role's phase rebuilds it (docs: campusFleet/docs/NATIVE_APPS.md).
import { Stack } from "expo-router";
import Screen from "@/legacy/screens/engineer-hardware";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Hardware & transit" }} />
      <Screen />
    </>
  );
}
