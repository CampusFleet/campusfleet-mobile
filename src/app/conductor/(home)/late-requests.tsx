import { Stack } from "expo-router";
import { WaitRequestsScreen } from "@/features/crew/WaitRequestsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Wait requests & SOS" }} />
      <WaitRequestsScreen role="conductor" />
    </>
  );
}
