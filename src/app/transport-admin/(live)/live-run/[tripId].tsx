import { Stack, useLocalSearchParams } from "expo-router";
import { LiveRunScreen } from "@/features/transport-admin/screens/LiveRunScreen";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Run" }} />
      <LiveRunScreen tripId={String(tripId || "")} />
    </>
  );
}
