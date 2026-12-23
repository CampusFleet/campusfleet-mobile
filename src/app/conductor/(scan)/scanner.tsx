import { Stack } from "expo-router";
import { ScannerScreen } from "@/features/conductor/ScannerScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Pass scanner" }} />
      <ScannerScreen />
    </>
  );
}
