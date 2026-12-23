import { Stack } from "expo-router";
import { DriverHomeScreen } from "@/features/driver/DriverHomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Duty" }} />
      <DriverHomeScreen />
    </>
  );
}
