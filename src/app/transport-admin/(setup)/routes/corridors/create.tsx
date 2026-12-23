import { useLocalSearchParams } from "expo-router";
import { CorridorEditorScreen } from "@/features/transport-admin/screens/RouteStudioScreens";

/** /transport-admin/routes/corridors/create[?routeId=] — the same step-by-step editor creates and edits. */
export default function Route() {
  const { routeId, campusId } = useLocalSearchParams<{ routeId?: string; campusId?: string }>();
  return <CorridorEditorScreen routeId={routeId ? String(routeId) : undefined} campusId={campusId ? String(campusId) : undefined} />;
}
