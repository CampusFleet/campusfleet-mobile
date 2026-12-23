import { Stack, useLocalSearchParams } from "expo-router";
import { BusDetailScreen } from "@/features/transport-manager/screens/BusDetailScreen";

export default function Route() {
  const { busId, tab, date, at } = useLocalSearchParams<{ busId: string; tab?: string; date?: string; at?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Bus" }} />
      <BusDetailScreen busId={Number(busId)} tab={tab} date={date} at={at} />
    </>
  );
}
