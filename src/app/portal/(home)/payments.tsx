// /portal/payments: semester pass, fees and receipts.
import { Stack } from "expo-router";
import { PaymentsScreen } from "@/features/student/MoneyScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Pass & fees" }} />
      <PaymentsScreen />
    </>
  );
}
