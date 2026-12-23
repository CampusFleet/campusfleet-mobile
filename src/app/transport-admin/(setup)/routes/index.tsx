import { Stack } from "expo-router";
import { RoutesScreen } from "@/features/transport-admin/screens/RouteStudioScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Routes and stops" }} />
      <RoutesScreen />
    </>
  );
}
