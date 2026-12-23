// <portal>/settings on the web: profile, appearance, notifications, call alerts, updates, sign out, delete account.
import { Stack } from "expo-router";
import { AccountScreen } from "@/features/shared/AccountScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Account" }} />
      <AccountScreen />
    </>
  );
}
