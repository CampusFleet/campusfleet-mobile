import { Stack } from "expo-router";
import { LocationsScreen } from "@/features/transport-admin/screens/LocationsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Campus locations" }} />
      <LocationsScreen />
    </>
  );
}
