import { Stack } from "expo-router";
import { AccountsScreen } from "@/features/admin/accounts/AccountsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Accounts" }} />
      <AccountsScreen portal="super_admin" />
    </>
  );
}
