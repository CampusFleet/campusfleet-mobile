// /teacher: today's numbers, shortcuts and classes.
import { Stack } from "expo-router";
import { TeacherHomeScreen } from "@/features/teacher/HomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Teacher desk" }} />
      <TeacherHomeScreen />
    </>
  );
}
