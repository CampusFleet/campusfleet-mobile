import { Stack, useLocalSearchParams } from "expo-router";
import { TripsScreen } from "@/features/transport-admin/screens/TripsScreens";

/** /transport-admin/trips[?shiftId=&day=]: shiftId (from Shifts → Schedule trip) opens the schedule form. */
export default function Route() {
  const { shiftId, day } = useLocalSearchParams<{ shiftId?: string; day?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Trips" }} />
      <TripsScreen shiftId={shiftId ? String(shiftId) : undefined} day={day ? String(day) : undefined} />
    </>
  );
}
