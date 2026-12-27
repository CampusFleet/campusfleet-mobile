// Web /transport-manager/student-trust: list, or one student's incidents with ?student=<id> (STUDENT_TRUST_LOW push).
import { Stack, useLocalSearchParams } from "expo-router";
import { StudentTrustScreen } from "@/features/trust/StudentTrustScreen";
export default function Route() {
  const { student } = useLocalSearchParams<{ student?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: student ? "Student" : "Student trust" }} />
      <StudentTrustScreen />
    </>
  );
}
