import { Stack } from "expo-router";
import { BusRoutesScreen } from "@/features/transport-admin/screens/BusRoutesScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Bus routes board" }} />
      <BusRoutesScreen />
    </>
  );
}
