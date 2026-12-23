import { Stack } from "expo-router";
import { UsersScreen } from "@/features/transport-admin/screens/UsersScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "User accounts" }} />
      <UsersScreen />
    </>
  );
}
