// /teacher/commute: the teacher's own ride today.
import { Stack } from "expo-router";
import { TeacherCommuteScreen } from "@/features/teacher/CommuteAndAccount";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "My commute" }} />
      <TeacherCommuteScreen />
    </>
  );
}
