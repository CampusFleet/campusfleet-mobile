import { Stack } from "expo-router";
import { ManifestScreen } from "@/features/conductor/ManifestScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Passenger manifest" }} />
      <ManifestScreen />
    </>
  );
}
