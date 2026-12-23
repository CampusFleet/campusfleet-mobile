import { Stack } from "expo-router";
import { GuideView } from "@/features/engineer/guide/GuideView";
import { engineerGuide } from "@/features/engineer/guide/content";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "How it works" }} />
      <GuideView guide={engineerGuide} />
    </>
  );
}
