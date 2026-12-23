import { Stack } from "expo-router";
import { CrewScreen } from "@/features/transport-admin/screens/CrewScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Bus crew" }} />
      <CrewScreen />
    </>
  );
}
