import { Stack } from "expo-router";
import { HubScreen } from "@/features/transport-manager/screens/HubScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Transport manager" }} />
      <HubScreen />
    </>
  );
}
