import { Stack } from "expo-router";
import { SetupScreen } from "@/features/transport-admin/screens/SetupScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Setup" }} />
      <SetupScreen />
    </>
  );
}
