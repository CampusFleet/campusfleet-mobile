import { Stack } from "expo-router";
import { Esp32Screen } from "@/features/engineer/Esp32Screen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "ESP32 readers and doors" }} />
      <Esp32Screen />
    </>
  );
}
