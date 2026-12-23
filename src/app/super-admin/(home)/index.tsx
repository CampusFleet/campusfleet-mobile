import { Stack } from "expo-router";
import { SuperAdminHomeScreen } from "@/features/super-admin/HomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Super Admin" }} />
      <SuperAdminHomeScreen />
    </>
  );
}
