import { Stack } from "expo-router";
import { RoutesScreen } from "@/features/super-admin/routes/RoutesScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Inter-campus routes" }} />
      <RoutesScreen />
    </>
  );
}
