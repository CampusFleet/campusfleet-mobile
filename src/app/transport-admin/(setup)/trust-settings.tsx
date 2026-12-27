// "Student trust score" settings (web: a section of /transport-admin/settings; /settings is Account in the app).
import { Stack } from "expo-router";
import { TrustSettingsScreen } from "@/features/trust/TrustSettingsScreen";
export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Student trust score" }} />
      <TrustSettingsScreen />
    </>
  );
}
