import { Stack } from "expo-router";
import { HubScreen } from "@/features/conductor/HubScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Conductor hub" }} />
      <HubScreen />
    </>
  );
}
