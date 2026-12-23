import { Stack, useLocalSearchParams } from "expo-router";
import { BusCamerasScreen } from "@/features/engineer/BusCamerasScreen";

export default function Route() {
  const { busId, bus } = useLocalSearchParams<{ busId: string; bus?: string }>();
  const label = bus ? `Bus ${bus}` : "Bus";
  return (
    <>
      <Stack.Screen options={{ title: `Cameras · ${label}` }} />
      <BusCamerasScreen busId={Number(busId)} busLabel={label} />
    </>
  );
}
