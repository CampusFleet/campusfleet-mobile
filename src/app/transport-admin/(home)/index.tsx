import { Stack } from "expo-router";
import { HomeScreen } from "@/features/transport-admin/screens/HomeScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Home" }} />
      <HomeScreen />
    </>
  );
}
