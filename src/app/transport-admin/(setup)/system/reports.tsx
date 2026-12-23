import { Stack } from "expo-router";
import { ReportsScreen } from "@/features/transport-admin/screens/ReportsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Reports" }} />
      <ReportsScreen />
    </>
  );
}
