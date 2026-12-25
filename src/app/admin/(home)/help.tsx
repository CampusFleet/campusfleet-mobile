import { Stack } from "expo-router";
import { GuideScreen } from "@/features/admin/help/GuideScreen";
import { adminGuide } from "@/features/admin/help/guide";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "How it works" }} />
      <GuideScreen guide={adminGuide} role="admin" />
    </>
  );
}
