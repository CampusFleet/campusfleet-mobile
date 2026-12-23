import { Stack, useLocalSearchParams } from "expo-router";
import { ClassDetailScreen } from "@/features/transport-admin/screens/ClassesScreens";

export default function Route() {
  const { classId } = useLocalSearchParams<{ classId: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Class" }} />
      <ClassDetailScreen classId={String(classId || "")} />
    </>
  );
}
