// /portal/qr: boarding methods switched on for the campus.
import { Stack } from "expo-router";
import { PassHubScreen } from "@/features/student/PassScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "How to board" }} />
      <PassHubScreen />
    </>
  );
}
