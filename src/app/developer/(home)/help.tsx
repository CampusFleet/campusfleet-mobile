import { Stack } from "expo-router";
import { GuideView } from "@/features/engineer/guide/GuideView";
import { developerGuide } from "@/features/developer/guide";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "How it works" }} />
      <GuideView guide={developerGuide} />
    </>
  );
}
