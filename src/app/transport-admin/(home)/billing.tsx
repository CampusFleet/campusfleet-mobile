import { Stack } from "expo-router";
import { BillingScreen } from "@/features/transport-admin/screens/BillingScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Fees and payments" }} />
      <BillingScreen />
    </>
  );
}
