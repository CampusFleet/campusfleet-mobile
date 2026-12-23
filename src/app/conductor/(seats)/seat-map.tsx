import { Stack } from "expo-router";
import { SeatMapScreen } from "@/features/conductor/SeatMapScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Live seat map" }} />
      <SeatMapScreen />
    </>
  );
}
