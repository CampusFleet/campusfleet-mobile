import { Stack, useLocalSearchParams } from "expo-router";
import { StudentDetailScreen } from "@/features/transport-admin/screens/StudentsScreens";

export default function Route() {
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Student" }} />
      <StudentDetailScreen studentId={String(studentId || "")} />
    </>
  );
}
