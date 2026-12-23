import { Stack } from "expo-router";
import { AuditScreen } from "@/features/admin/audit/AuditScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Audit log" }} />
      <AuditScreen />
    </>
  );
}
