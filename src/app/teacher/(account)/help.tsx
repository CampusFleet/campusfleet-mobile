// /teacher/help: "How it works" from the teacher guide (src/features/shared/guides).
import { Stack } from "expo-router";
import { HelpScreen } from "@/features/shared/HelpScreen";
import { teacherGuide } from "@/features/shared/guides";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "How it works" }} />
      <HelpScreen guide={teacherGuide} />
    </>
  );
}
