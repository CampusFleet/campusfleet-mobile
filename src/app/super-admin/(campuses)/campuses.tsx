import { Stack } from "expo-router";
import { CampusesScreen } from "@/features/super-admin/campuses/CampusesScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Campuses" }} />
      <CampusesScreen />
    </>
  );
}
