import { Stack } from "expo-router";
import { BusDirectoryScreen } from "@/features/transport-manager/screens/BusDirectoryScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Bus monitor" }} />
      <BusDirectoryScreen />
    </>
  );
}
