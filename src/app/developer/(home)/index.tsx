import { Stack } from "expo-router";
import { ErrorInboxScreen } from "@/features/developer/ErrorInboxScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Errors" }} />
      <ErrorInboxScreen />
    </>
  );
}
