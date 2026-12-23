import { Stack, useLocalSearchParams } from "expo-router";
import { TripRouteScreen } from "@/features/transport-admin/screens/TripsScreens";

export default function Route() {
  const { day, shiftId, routeId } = useLocalSearchParams<{ day: string; shiftId: string; routeId: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Route" }} />
      <TripRouteScreen day={String(day || "")} shiftId={String(shiftId || "")} routeId={String(routeId || "")} />
    </>
  );
}
