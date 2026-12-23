// /portal/plan: semester pass or pay per trip.
import { Stack } from "expo-router";
import { PlanScreen } from "@/features/student/MoneyScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Plan" }} />
      <PlanScreen />
    </>
  );
}
