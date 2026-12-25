import { Stack } from "expo-router";
import { BusQrScreen } from "@/features/conductor/BusQrScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Live check-in QR" }} />
      <BusQrScreen />
    </>
  );
}
