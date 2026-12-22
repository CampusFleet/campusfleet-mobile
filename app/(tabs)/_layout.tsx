import { Pressable } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { Bell, BusFront, MapPin, MessageSquare, QrCode, User } from "lucide-react-native";
import { useAuth } from "@/lib/auth-context";
import { isCrewOrManageRole, isTeacherRole } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";

function HeaderAlertsButton() {
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => router.push("/(tabs)/notifications")}
      accessibilityRole="button"
      accessibilityLabel="Open alerts"
      hitSlop={8}
      style={{
        width: 44,
        height: 44,
        marginRight: 6,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Bell size={22} color={colors.foreground} strokeWidth={2} />
    </Pressable>
  );
}

export default function TabLayout() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const isCrew = isCrewOrManageRole(user?.role);
  const isTeacher = isTeacherRole(user?.role);
  const isStudent = user?.role === "student";
  const hideStudentTabs = !isStudent;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: "600",
        },
        headerStyle: {
          backgroundColor: colors.card,
          borderBottomColor: colors.border,
          borderBottomWidth: 1,
        },
        headerShadowVisible: false,
        headerTintColor: colors.foreground,
        headerTitleStyle: { fontWeight: "700", fontSize: 18 },
        headerRight: () => (isStudent ? <HeaderAlertsButton /> : null),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: isCrew
            ? "Duty"
            : isTeacher
              ? "Classes"
              : user?.role === "developer"
                ? "Errors"
                : user?.role === "student"
                  ? "My Commute"
                  : "Home",
          tabBarIcon: ({ color }) => <BusFront size={23} color={color} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="pass"
        options={{
          title: "Pass",
          href: hideStudentTabs ? null : undefined,
          tabBarIcon: ({ color }) => <QrCode size={23} color={color} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="radar"
        options={{
          title: "Radar",
          href: hideStudentTabs ? null : undefined,
          tabBarIcon: ({ color }) => <MapPin size={23} color={color} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: "Chat",
          tabBarIcon: ({ color }) => <MessageSquare size={23} color={color} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Alerts",
          href: hideStudentTabs ? undefined : null,
          tabBarIcon: ({ color }) => <Bell size={23} color={color} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Account",
          tabBarIcon: ({ color }) => <User size={23} color={color} strokeWidth={2} />,
        }}
      />
    </Tabs>
  );
}
