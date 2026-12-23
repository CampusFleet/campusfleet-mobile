// Phase 0: the Gemini-built screen, until this role's phase rebuilds it (docs: platform/docs/NATIVE_APPS.md).
import { Stack } from "expo-router";
import Screen from "@/legacy/screens/tab-radar";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Radar" }} />
      <Screen />
    </>
  );
}
