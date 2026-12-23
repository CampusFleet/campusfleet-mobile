import { Stack } from "expo-router";
import { DemandScreen } from "@/features/transport-admin/screens/DemandScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Passenger demand" }} />
      <DemandScreen />
    </>
  );
}
