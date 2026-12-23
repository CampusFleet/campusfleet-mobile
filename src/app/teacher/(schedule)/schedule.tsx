// /teacher/schedule: weekly bus shifts per class.
import { Stack } from "expo-router";
import { TeacherScheduleScreen } from "@/features/teacher/ScheduleScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Class timetable" }} />
      <TeacherScheduleScreen />
    </>
  );
}
