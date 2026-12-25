import { Stack } from "expo-router";
import { CampusQrScreen } from "@/features/transport-manager/screens/CampusQrScreen";
export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Campus check-in QR" }} />
      <CampusQrScreen />
    </>
  );
}
