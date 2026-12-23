// Registers the background GPS task (TaskManager.defineTask at module scope) before any driver screen renders.
import "@/features/driver/location-task";
import { View } from "react-native";
import { ToastHost } from "@/features/crew/components/Toast";
import { PortalTabs } from "@/navigation/PortalTabs";

export default function Layout() {
  return (
    <View style={{ flex: 1 }}>
      <PortalTabs role="driver" />
      <ToastHost />
    </View>
  );
}
