// /portal/onboarding: details, home and pickup stop, pass photo, Face ID.
import { Stack } from "expo-router";
import { OnboardingScreen } from "@/features/student/OnboardingScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Your details" }} />
      <OnboardingScreen />
    </>
  );
}
