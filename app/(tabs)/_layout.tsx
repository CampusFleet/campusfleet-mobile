import { Pressable } from "react-native";
import { SymbolView } from "expo-symbols";
import { Tabs, useRouter } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import { BRAND_COLOR } from "@/lib/config";
import { isCrewOrManageRole, isTeacherRole } from "@/lib/format";

function HeaderAlertsButton() {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push("/(tabs)/notifications")}
      accessibilityRole="button"
      accessibilityLabel="Open alerts"
      hitSlop={8}
      style={{ marginRight: 14 }}
    >
      <SymbolView
        name={{ ios: "bell.fill", android: "notifications", web: "notifications" }}
        tintColor={BRAND_COLOR}
        size={22}
      />
    </Pressable>
  );
}

export default function TabLayout() {
  const { user } = useAuth();
  const isCrew = isCrewOrManageRole(user?.role);
  const isTeacher = isTeacherRole(user?.role);
  const hideStudentTabs = isCrew || isTeacher;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: BRAND_COLOR,
        headerTitleStyle: { fontWeight: "700" },
        headerRight: () => (hideStudentTabs ? null : <HeaderAlertsButton />),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: isCrew ? "Duty" : isTeacher ? "Classes" : "My Commute",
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
        name="pass"
        options={{
          title: "Pass",
          href: hideStudentTabs ? null : undefined,
          tabBarIcon: ({ color }) => (
            <SymbolView
              name={{ ios: "qrcode", android: "qr_code_2", web: "qr_code_2" }}
              tintColor={color}
              size={24}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="radar"
        options={{
          title: "Radar",
          href: hideStudentTabs ? null : undefined,
          tabBarIcon: ({ color }) => (
            <SymbolView
              name={{ ios: "location.fill", android: "my_location", web: "my_location" }}
              tintColor={color}
              size={24}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: "Chat",
          tabBarIcon: ({ color }) => (
            <SymbolView
              name={{ ios: "bubble.left.and.bubble.right.fill", android: "chat", web: "chat" }}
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
          href: hideStudentTabs ? undefined : null,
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
