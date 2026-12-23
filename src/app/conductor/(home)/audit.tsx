import { Stack } from "expo-router";
import { AuditScreen } from "@/features/conductor/AuditScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Attendance audit" }} />
      <AuditScreen />
    </>
  );
}
