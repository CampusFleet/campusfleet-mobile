import { Stack } from "expo-router";
import { CamerasScreen } from "@/features/engineer/CamerasScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Bus cameras" }} />
      <CamerasScreen />
    </>
  );
}
