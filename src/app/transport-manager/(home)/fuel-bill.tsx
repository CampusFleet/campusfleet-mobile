import { Stack } from "expo-router";
import { ManagerFuelBillScreen } from "@/features/transport-manager/screens/FuelScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Add fuel bill" }} />
      <ManagerFuelBillScreen />
    </>
  );
}
