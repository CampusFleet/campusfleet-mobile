import { Stack, useLocalSearchParams } from "expo-router";
import { TripRunScreen } from "@/features/transport-admin/screens/TripsScreens";

export default function Route() {
  const { tripId, day } = useLocalSearchParams<{ tripId: string; day?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Riders" }} />
      <TripRunScreen tripId={String(tripId || "")} day={day ? String(day) : undefined} />
    </>
  );
}
