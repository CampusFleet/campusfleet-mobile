import { Stack } from "expo-router";
import { IntroVideoModal } from "@/components/IntroVideoModal";
import { EngineerHomeScreen } from "@/features/engineer/EngineerHomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Home" }} />
      <EngineerHomeScreen />
      <IntroVideoModal role="transport_engineer" />
    </>
  );
}
