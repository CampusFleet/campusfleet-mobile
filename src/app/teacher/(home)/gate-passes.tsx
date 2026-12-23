// /teacher/gate-passes: approve or decline leave-early requests.
import { Stack } from "expo-router";
import { GatePassesScreen } from "@/features/teacher/GatePassesScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Gate passes" }} />
      <GatePassesScreen />
    </>
  );
}
