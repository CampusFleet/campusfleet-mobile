// /portal: today's ride, roll call, invitations, setup steps.
import { Stack } from "expo-router";
import { StudentHomeScreen } from "@/features/student/HomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "My Commute" }} />
      <StudentHomeScreen />
    </>
  );
}
