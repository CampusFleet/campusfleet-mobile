import { Stack } from "expo-router";
import { CombineBusesScreen } from "@/features/transport-manager/screens/CombineBusesScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Combine buses" }} />
      <CombineBusesScreen />
    </>
  );
}
