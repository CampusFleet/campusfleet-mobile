// /portal/tracker: same screen as /portal/radar (web re-exports it).
import { Stack } from "expo-router";
import { RadarScreen } from "@/features/student/RadarScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Live bus" }} />
      <RadarScreen />
    </>
  );
}
