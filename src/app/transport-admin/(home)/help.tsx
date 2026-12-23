import { Stack } from "expo-router";
import { HelpScreen } from "@/features/transport-admin/screens/HelpScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "How it works" }} />
      <HelpScreen />
    </>
  );
}
