// /teacher/attendance: who boarded a bus today.
import { Stack } from "expo-router";
import { TeacherAttendanceScreen } from "@/features/teacher/AttendanceScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Attendance" }} />
      <TeacherAttendanceScreen />
    </>
  );
}
