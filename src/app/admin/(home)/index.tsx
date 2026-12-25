import { Stack } from "expo-router";
import { IntroVideoModal } from "@/components/IntroVideoModal";
import { AdminHomeScreen } from "@/features/admin/HomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Admin" }} />
      <AdminHomeScreen />
      <IntroVideoModal role="admin" />
    </>
  );
}
