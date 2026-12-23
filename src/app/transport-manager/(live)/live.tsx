import { Stack } from "expo-router";
import { LiveFleetScreen } from "@/features/transport-manager/screens/LiveFleetScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Live fleet" }} />
      <LiveFleetScreen />
    </>
  );
}
