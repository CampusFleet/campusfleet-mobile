import { Stack } from "expo-router";
import { ScanPassScreen } from "@/features/transport-manager/screens/RunToolsScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Scan a pass" }} />
      <ScanPassScreen />
    </>
  );
}
