import { Stack } from "expo-router";
import { IntroVideoModal } from "@/components/IntroVideoModal";
import { HomeScreen } from "@/features/transport-admin/screens/HomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Home" }} />
      <HomeScreen />
      <IntroVideoModal role="transport_admin" />
    </>
  );
}
