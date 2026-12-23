import { Stack } from "expo-router";
import { MaintenanceScreen } from "@/features/transport-admin/screens/MaintenanceScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Bus repairs" }} />
      <MaintenanceScreen />
    </>
  );
}
