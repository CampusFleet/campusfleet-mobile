import { Stack } from "expo-router";
import { ReservationsScreen } from "@/features/transport-admin/screens/ReservationsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Daily bookings" }} />
      <ReservationsScreen />
    </>
  );
}
