import { Stack } from "expo-router";
import { TransitSettingsScreen } from "@/features/engineer/TransitSettingsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Transit settings" }} />
      <TransitSettingsScreen />
    </>
  );
}
