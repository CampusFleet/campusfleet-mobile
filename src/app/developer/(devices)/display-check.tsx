import { Stack, useLocalSearchParams } from "expo-router";
import { DisplayCheckScreen } from "@/features/developer/DisplayCheckScreen";

export default function Route() {
  const { busId, campusId } = useLocalSearchParams<{ busId?: string; campusId?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Check door display" }} />
      <DisplayCheckScreen busId={Number(busId)} campusId={campusId || null} />
    </>
  );
}
