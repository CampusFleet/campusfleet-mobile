import { Stack } from "expo-router";
import { ManagerFuelScreen } from "@/features/transport-manager/screens/FuelScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Fuel bills" }} />
      <ManagerFuelScreen />
    </>
  );
}
