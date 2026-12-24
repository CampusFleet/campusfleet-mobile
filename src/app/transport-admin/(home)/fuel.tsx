import { Stack } from "expo-router";
import { FuelScreen } from "@/features/transport-admin/screens/FuelScreen";
export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Fuel" }} />
      <FuelScreen />
    </>
  );
}
