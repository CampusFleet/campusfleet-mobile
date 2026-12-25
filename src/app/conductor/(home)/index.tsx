import { Stack } from "expo-router";
import { IntroVideoModal } from "@/components/IntroVideoModal";
import { HubScreen } from "@/features/conductor/HubScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Conductor hub" }} />
      <HubScreen />
      <IntroVideoModal role="conductor" />
    </>
  );
}
