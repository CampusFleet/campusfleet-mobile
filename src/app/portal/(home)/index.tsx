// /portal: today's ride, roll call, invitations, setup steps.
import { Stack } from "expo-router";
import { IntroVideoModal } from "@/components/IntroVideoModal";
import { StudentHomeScreen } from "@/features/student/HomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "My Commute" }} />
      <StudentHomeScreen />
      <IntroVideoModal role="student" />
    </>
  );
}
