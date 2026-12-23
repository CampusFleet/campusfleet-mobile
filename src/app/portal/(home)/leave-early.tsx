// /portal/leave-early: ask the class teacher for an earlier bus home.
import { Stack } from "expo-router";
import { LeaveEarlyScreen } from "@/features/student/LeaveEarlyScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Leave early" }} />
      <LeaveEarlyScreen />
    </>
  );
}
