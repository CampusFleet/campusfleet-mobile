// /portal/qr/show: rotating signed bus pass (always available, cached offline).
import { Stack } from "expo-router";
import { PassShowScreen } from "@/features/student/PassScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Bus pass" }} />
      <PassShowScreen />
    </>
  );
}
