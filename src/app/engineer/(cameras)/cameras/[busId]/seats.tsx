import { Stack, useLocalSearchParams } from "expo-router";
import { SeatMarkingScreen } from "@/features/engineer/SeatMarkingScreen";

export default function Route() {
  const { busId, channel, bus } = useLocalSearchParams<{ busId: string; channel?: string; bus?: string }>();
  const ch = channel && /^CH([1-9]|1[0-6])$/.test(channel) ? channel : "CH1";
  const label = bus || "Bus";
  return (
    <>
      <Stack.Screen options={{ title: `Mark seats · ${ch}` }} />
      <SeatMarkingScreen busId={Number(busId)} channel={ch} busLabel={label} />
    </>
  );
}
