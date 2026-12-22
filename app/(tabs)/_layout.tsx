import { SymbolView } from "expo-symbols";
import { Tabs } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import { BRAND_COLOR } from "@/lib/config";
import { isCrewOrManageRole } from "@/lib/format";

export default function TabLayout() {
  const { user } = useAuth();
  const isCrew = isCrewOrManageRole(user?.role);

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: BRAND_COLOR,
        headerTitleStyle: { fontWeight: "700" },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: isCrew ? "Duty" : "My Commute",
          tabBarIcon: ({ color }) => (
            <SymbolView
              name={{ ios: "bus.fill", android: "directions_bus", web: "directions_bus" }}
              tintColor={color}
              size={24}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Alerts",
          tabBarIcon: ({ color }) => (
            <SymbolView
              name={{ ios: "bell.fill", android: "notifications", web: "notifications" }}
              tintColor={color}
              size={24}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Account",
          tabBarIcon: ({ color }) => (
            <SymbolView
              name={{ ios: "person.fill", android: "person", web: "person" }}
              tintColor={color}
              size={24}
            />
          ),
        }}
      />
    </Tabs>
  );
}
