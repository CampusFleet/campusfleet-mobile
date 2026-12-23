import { Stack } from "expo-router";
import { BusesScreen } from "@/features/transport-admin/screens/BusesScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Bus fleet" }} />
      <BusesScreen />
    </>
  );
}
