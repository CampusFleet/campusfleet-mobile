import { Stack } from "expo-router";
import { DispatchScreen } from "@/features/transport-manager/screens/DispatchScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Today's trips" }} />
      <DispatchScreen />
    </>
  );
}
