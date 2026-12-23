import { Stack, useLocalSearchParams } from "expo-router";
import { RunSeatMapScreen } from "@/features/transport-manager/screens/RunSeatMapScreen";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Seats and passengers" }} />
      <RunSeatMapScreen tripId={typeof tripId === "string" && tripId ? tripId : undefined} />
    </>
  );
}
