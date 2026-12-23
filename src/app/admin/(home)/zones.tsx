import { Stack } from "expo-router";
import { ZonesScreen } from "@/features/admin/zones/ZonesScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Zones" }} />
      <ZonesScreen />
    </>
  );
}
