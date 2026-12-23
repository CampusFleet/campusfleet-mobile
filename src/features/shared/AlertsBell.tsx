/** Header bell with the unread count; opens the portal's Alerts screen. */
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Bell } from "lucide-react-native";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useInbox, type InboxAudience } from "./api";

export function AlertsBell({ audience }: { audience: InboxAudience }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const inbox = useInbox(audience, { refetchInterval: 120_000 });
  const unread = inbox.data?.unread ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread ? `Alerts, ${unread} unread` : "Alerts"}
      hitSlop={6}
      onPress={() => router.push(to("notifications"))}
      style={styles.btn}
    >
      <Bell size={22} color={colors.foreground} />
      {unread > 0 ? (
        <View style={[styles.dot, { backgroundColor: colors.danger }]}>
          <Text style={styles.count}>{unread > 9 ? "9+" : unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute", top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  count: { color: "#ffffff", fontSize: 12, fontWeight: "700" },
});
