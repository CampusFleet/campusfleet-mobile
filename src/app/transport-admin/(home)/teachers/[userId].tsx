import { useLocalSearchParams } from "expo-router";
import { TeacherRideScreen } from "@/features/transport-admin/screens/TeachersScreens";

export default function Route() {
  const { userId, name } = useLocalSearchParams<{ userId: string; name?: string }>();
  return <TeacherRideScreen userId={String(userId || "")} name={name ? String(name) : undefined} />;
}
