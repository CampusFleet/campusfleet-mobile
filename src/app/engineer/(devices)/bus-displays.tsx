import { Stack } from "expo-router";
import { BusDisplaysScreen } from "@/features/engineer/BusDisplaysScreen";
export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Bus door displays" }} />
      <BusDisplaysScreen />
    </>
  );
}
