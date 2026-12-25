import { Stack } from "expo-router";
import { IntroVideoModal } from "@/components/IntroVideoModal";
import { HubScreen } from "@/features/transport-manager/screens/HubScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Transport manager" }} />
      <HubScreen />
      <IntroVideoModal role="transport_manager" />
    </>
  );
}
