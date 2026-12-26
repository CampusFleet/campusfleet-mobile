import { Stack, useLocalSearchParams } from "expo-router";
import { BusDisplaySetupScreen } from "@/features/developer/BusDisplaySetupScreen";

export default function Route() {
  const { busId, campusId } = useLocalSearchParams<{ busId?: string; campusId?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Set up door display" }} />
      <BusDisplaySetupScreen busId={Number(busId)} campusId={campusId || null} />
    </>
  );
}
