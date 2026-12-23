import { Stack } from "expo-router";
import { PaymentsScreen } from "@/features/transport-manager/screens/PaymentsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Fee payments" }} />
      <PaymentsScreen />
    </>
  );
}
