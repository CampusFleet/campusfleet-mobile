import { View } from "react-native";
import { ToastHost } from "@/features/crew/components/Toast";
import { PortalTabs } from "@/navigation/PortalTabs";

export default function Layout() {
  return (
    <View style={{ flex: 1 }}>
      <PortalTabs role="conductor" />
      <ToastHost />
    </View>
  );
}
