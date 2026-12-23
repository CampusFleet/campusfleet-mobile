import { Stack } from "expo-router";
import { FaceMetricsScreen } from "@/features/transport-manager/screens/FaceMetricsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Face ID metrics" }} />
      <FaceMetricsScreen />
    </>
  );
}
