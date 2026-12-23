import { Stack, useLocalSearchParams } from "expo-router";
import { RunMapScreen } from "@/features/transport-manager/screens/RunMapScreen";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Run" }} />
      <RunMapScreen tripId={typeof tripId === "string" && tripId ? tripId : undefined} />
    </>
  );
}
