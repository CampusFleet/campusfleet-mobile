// /portal/qr: "How to board", the boarding methods that work for the student now (GET /api/students/boarding-options).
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
