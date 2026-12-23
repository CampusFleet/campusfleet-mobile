import { Stack, useLocalSearchParams } from "expo-router";
import { ErrorDetailScreen } from "@/features/developer/ErrorDetailScreen";

export default function Route() {
  const { fingerprint } = useLocalSearchParams<{ fingerprint: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "Error details" }} />
      <ErrorDetailScreen fingerprint={String(fingerprint ?? "")} />
    </>
  );
}
