import { Stack, useLocalSearchParams } from "expo-router";
import { TripShiftScreen } from "@/features/transport-admin/screens/TripsScreens";

export default function Route() {
  const { day, shiftId } = useLocalSearchParams<{ day: string; shiftId: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Shift" }} />
      <TripShiftScreen day={String(day || "")} shiftId={String(shiftId || "")} />
    </>
  );
}
