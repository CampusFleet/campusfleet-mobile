// /portal/wallet: balance, add money, refunds, history.
import { Stack } from "expo-router";
import { WalletScreen } from "@/features/student/MoneyScreens";

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: "Wallet" }} />
      <WalletScreen />
    </>
  );
}
