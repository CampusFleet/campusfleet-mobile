import { Stack, useLocalSearchParams } from "expo-router";
import { RunScannerScreen } from "@/features/transport-manager/screens/RunToolsScreens";

export default function Route() {
  const { tripId } = useLocalSearchParams<{ tripId?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Scan passes" }} />
      <RunScannerScreen tripId={typeof tripId === "string" && tripId ? tripId : undefined} />
    </>
  );
}
