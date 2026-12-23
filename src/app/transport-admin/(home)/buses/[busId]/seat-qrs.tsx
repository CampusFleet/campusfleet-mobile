import { Stack, useLocalSearchParams } from "expo-router";
import { SeatQrsScreen } from "@/features/transport-admin/screens/SeatQrsScreen";

export default function Route() {
  const { busId } = useLocalSearchParams<{ busId: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Seat QR codes" }} />
      <SeatQrsScreen busId={Number(busId)} />
    </>
  );
}
