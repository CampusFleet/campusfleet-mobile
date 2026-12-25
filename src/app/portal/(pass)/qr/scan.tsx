// /portal/qr/scan: scan a live check-in QR (conductor's phone, transport manager's campus QR, bus door screen). Always available.
import { Stack } from "expo-router";
import { PassScanScreen } from "@/features/student/PassScreens";
export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Scan a check-in QR" }} />
      <PassScanScreen />
    </>
  );
}
