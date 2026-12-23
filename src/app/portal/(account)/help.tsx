// /portal/help: "How it works" from the student guide (src/features/shared/guides).
import { Stack } from "expo-router";
import { HelpScreen } from "@/features/shared/HelpScreen";
import { studentGuide } from "@/features/shared/guides";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "How it works" }} />
      <HelpScreen guide={studentGuide} />
    </>
  );
}
