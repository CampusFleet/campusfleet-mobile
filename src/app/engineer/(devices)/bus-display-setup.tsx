import { Stack, useLocalSearchParams } from "expo-router";
import { BusDisplaySetupScreen } from "@/features/engineer/BusDisplaySetupScreen";
export default function Route() {
  const { busId } = useLocalSearchParams<{ busId?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Set up door display" }} />
      <BusDisplaySetupScreen busId={Number(busId)} />
    </>
  );
}
