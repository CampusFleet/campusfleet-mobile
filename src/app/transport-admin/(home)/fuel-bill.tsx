import { Stack } from "expo-router";
import { AdminFuelBillScreen } from "@/features/fuel/FuelBillScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Add fuel bill" }} />
      <AdminFuelBillScreen />
    </>
  );
}
