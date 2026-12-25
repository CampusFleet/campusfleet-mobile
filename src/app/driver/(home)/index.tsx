import { Stack } from "expo-router";
import { IntroVideoModal } from "@/components/IntroVideoModal";
import { DriverHomeScreen } from "@/features/driver/DriverHomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Duty" }} />
      <DriverHomeScreen />
      <IntroVideoModal role="driver" />
    </>
  );
}
