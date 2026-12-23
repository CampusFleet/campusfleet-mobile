import { Stack } from "expo-router";
import { TeachersScreen } from "@/features/transport-admin/screens/TeachersScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Teachers on the bus" }} />
      <TeachersScreen />
    </>
  );
}
