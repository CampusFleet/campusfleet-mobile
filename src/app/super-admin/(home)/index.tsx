import { Stack } from "expo-router";
import { IntroVideoModal } from "@/components/IntroVideoModal";
import { SuperAdminHomeScreen } from "@/features/super-admin/HomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Super Admin" }} />
      <SuperAdminHomeScreen />
      <IntroVideoModal role="super_admin" />
    </>
  );
}
