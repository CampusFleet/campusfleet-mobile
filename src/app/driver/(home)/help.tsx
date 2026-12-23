import { Stack } from "expo-router";
import { driverGuide } from "@/features/driver/guide";
import { HelpScreen } from "@/features/crew/help/HelpScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "How it works" }} />
      <HelpScreen guide={driverGuide} />
    </>
  );
}
