// /portal/radar: the student's own bus on the map.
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
