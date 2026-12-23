import { Stack } from "expo-router";
import { ClassesScreen } from "@/features/transport-admin/screens/ClassesScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Classes and batches" }} />
      <ClassesScreen />
    </>
  );
}
