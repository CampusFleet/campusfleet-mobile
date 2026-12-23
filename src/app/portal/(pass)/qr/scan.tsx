// /portal/qr/scan: scan the bus door or seat QR when the policy allows it.
import { Stack } from "expo-router";
import { PassScanScreen } from "@/features/student/PassScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Scan the bus QR" }} />
      <PassScanScreen />
    </>
  );
}
