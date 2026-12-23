import { Stack } from "expo-router";
import { ShiftsScreen } from "@/features/transport-admin/screens/ShiftsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Shifts" }} />
      <ShiftsScreen />
    </>
  );
}
