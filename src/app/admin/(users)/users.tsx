import { Stack } from "expo-router";
import { AccountsScreen } from "@/features/admin/accounts/AccountsScreen";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Accounts and roles" }} />
      <AccountsScreen portal="admin" />
    </>
  );
}
