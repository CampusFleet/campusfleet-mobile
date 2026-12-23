import { Stack } from "expo-router";
import { HelpScreen } from "@/features/transport-manager/screens/HelpScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "How it works" }} />
      <HelpScreen />
    </>
  );
}
