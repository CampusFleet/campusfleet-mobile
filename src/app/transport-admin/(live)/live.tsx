import { Stack } from "expo-router";
import { LiveScreen } from "@/features/transport-admin/screens/LiveScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Live fleet" }} />
      <LiveScreen />
    </>
  );
}
