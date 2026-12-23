import { Stack } from "expo-router";
import { DataSourcesScreen } from "@/features/engineer/DataSourcesScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Bus data sources" }} />
      <DataSourcesScreen />
    </>
  );
}
