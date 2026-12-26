import { Stack } from "expo-router";
import { DevicesScreen } from "@/features/developer/DevicesScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Devices" }} />
      <DevicesScreen />
    </>
  );
}
