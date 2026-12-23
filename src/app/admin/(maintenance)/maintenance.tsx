import { Stack } from "expo-router";
import { MaintenanceScreen } from "@/features/admin/maintenance/MaintenanceScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Maintenance" }} />
      <MaintenanceScreen />
    </>
  );
}
