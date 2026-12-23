import { Stack } from "expo-router";
import { RfidScreen } from "@/features/engineer/RfidScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "RFID cards" }} />
      <RfidScreen />
    </>
  );
}
