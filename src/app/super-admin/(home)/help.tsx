import { Stack } from "expo-router";
import { GuideScreen } from "@/features/admin/help/GuideScreen";
import { superAdminGuide } from "@/features/super-admin/help/guide";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "How it works" }} />
      <GuideScreen guide={superAdminGuide} role="super_admin" />
    </>
  );
}
