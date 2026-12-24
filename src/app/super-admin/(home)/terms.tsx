import { Stack } from "expo-router";
import { TermsScreen } from "@/features/super-admin/terms/TermsScreen";
export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Terms and Conditions" }} />
      <TermsScreen />
    </>
  );
}
