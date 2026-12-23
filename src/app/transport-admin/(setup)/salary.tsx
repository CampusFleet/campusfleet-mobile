import { Stack } from "expo-router";
import { SalaryScreen } from "@/features/transport-admin/screens/SalaryScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Staff payroll" }} />
      <SalaryScreen />
    </>
  );
}
