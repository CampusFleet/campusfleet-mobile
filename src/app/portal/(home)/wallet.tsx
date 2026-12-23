// Phase 0: the Gemini-built screen, until this role's phase rebuilds it (docs: platform/docs/NATIVE_APPS.md).
import { Stack } from "expo-router";
import Screen from "@/legacy/screens/wallet";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Pass & wallet" }} />
      <Screen />
    </>
  );
}
