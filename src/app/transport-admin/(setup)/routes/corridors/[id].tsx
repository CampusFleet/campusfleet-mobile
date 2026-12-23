import { Stack, useLocalSearchParams } from "expo-router";
import { CorridorDetailScreen } from "@/features/transport-admin/screens/RouteStudioScreens";

export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Corridor" }} />
      <CorridorDetailScreen routeId={String(id || "")} />
    </>
  );
}
