import { Stack } from "expo-router";
import { RfidReadersScreen } from "@/features/engineer/RfidReadersScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "RFID readers" }} />
      <RfidReadersScreen />
    </>
  );
}
