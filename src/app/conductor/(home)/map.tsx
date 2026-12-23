import { Stack } from "expo-router";
import { CrewMapScreen } from "@/features/crew/CrewMapScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Live map" }} />
      <CrewMapScreen role="conductor" />
    </>
  );
}
