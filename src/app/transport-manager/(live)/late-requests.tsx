import { Stack, useLocalSearchParams } from "expo-router";
import { RunWaitRequestsScreen } from "@/features/transport-manager/screens/RunToolsScreens";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Wait requests" }} />
      <RunWaitRequestsScreen tripId={typeof tripId === "string" && tripId ? tripId : undefined} />
    </>
  );
}
