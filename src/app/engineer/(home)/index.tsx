import { Stack } from "expo-router";
import { EngineerHomeScreen } from "@/features/engineer/EngineerHomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Home" }} />
      <EngineerHomeScreen />
    </>
  );
}
