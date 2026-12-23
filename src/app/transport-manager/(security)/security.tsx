import { Stack, useLocalSearchParams } from "expo-router";
import { SecurityScreen } from "@/features/transport-manager/screens/SecurityScreen";

export default function Route() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Security" }} />
      <SecurityScreen tab={tab} />
    </>
  );
}
