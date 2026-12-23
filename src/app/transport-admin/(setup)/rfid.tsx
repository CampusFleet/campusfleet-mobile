import { Stack } from "expo-router";
import { RfidScreen } from "@/features/transport-admin/screens/HardwareScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "RFID smart cards" }} />
      <RfidScreen />
    </>
  );
}
