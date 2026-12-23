// Phase 0: the Gemini-built screen, until this role's phase rebuilds it (docs: campusFleet/docs/NATIVE_APPS.md).
import { Stack } from "expo-router";
import Screen from "@/legacy/screens/admin-users";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Accounts & roles" }} />
      <Screen />
    </>
  );
}
