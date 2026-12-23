import { Stack } from "expo-router";
import { conductorGuide } from "@/features/conductor/guide";
import { HelpScreen } from "@/features/crew/help/HelpScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "How it works" }} />
      <HelpScreen guide={conductorGuide} />
    </>
  );
}
