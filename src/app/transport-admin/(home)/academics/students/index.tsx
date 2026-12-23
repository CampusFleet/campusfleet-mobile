import { Stack } from "expo-router";
import { StudentsScreen } from "@/features/transport-admin/screens/StudentsScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Students and passes" }} />
      <StudentsScreen />
    </>
  );
}
