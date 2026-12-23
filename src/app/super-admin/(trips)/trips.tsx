import { Stack } from "expo-router";
import { TripsScreen } from "@/features/super-admin/trips/TripsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Inter-campus trips" }} />
      <TripsScreen />
    </>
  );
}
