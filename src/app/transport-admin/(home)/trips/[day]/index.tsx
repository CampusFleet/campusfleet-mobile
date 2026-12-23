import { useLocalSearchParams } from "expo-router";
import { TripDayScreen } from "@/features/transport-admin/screens/TripsScreens";

export default function Route() {
  const { day } = useLocalSearchParams<{ day: string }>();
  return <TripDayScreen day={String(day || "")} />;
}
