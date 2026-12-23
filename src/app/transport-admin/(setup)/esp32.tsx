import { Stack } from "expo-router";
import { Esp32Screen } from "@/features/transport-admin/screens/HardwareScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "ESP32 terminals" }} />
      <Esp32Screen />
    </>
  );
}
