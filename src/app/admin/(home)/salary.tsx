import { Stack } from "expo-router";
import { PayrollScreen } from "@/features/admin/payroll/PayrollScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Staff payroll" }} />
      <PayrollScreen />
    </>
  );
}
