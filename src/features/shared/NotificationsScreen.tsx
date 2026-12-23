/**
 * Alerts inbox for any role (web: the bell menu, GET/PATCH /api/notifications). `audience` picks the portal's
 * slice ("commuter" for students and teachers, "staff" for crew and office roles, "all" for admins).
 * Tapping an alert marks it read and opens its link inside the user's own portal (appHref).
 */
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Bell, CheckCheck } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen, Segmented, Skeleton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { formatSavedAgo } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import { appHref } from "@/navigation/hrefs";
import { useInbox, useMarkRead, type InboxAudience } from "./api";
import type { InboxItem } from "./schemas";

type Filter = "all" | "unread";

export function NotificationsScreen({ audience }: { audience: InboxAudience }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const inbox = useInbox(audience);
  const mark = useMarkRead(audience);
  const [filter, setFilter] = useState<Filter>("all");

  const openItem = (n: InboxItem) => {
    if (!n.isRead) mark.mutate({ ids: [n.id] });
    if (n.url) router.push(appHref(n.url, user?.role));
  };

  return (
    <Screen onRefresh={() => inbox.refetch()}>
      <QueryState query={inbox} skeleton={<Skeleton lines={5} height={64} />}>
        {(data) => {
          const shown = filter === "unread" ? data.items.filter((i) => !i.isRead) : data.items;
          return (
            <>
              <View style={styles.top}>
                <View style={styles.flex}>
                  <Segmented<Filter>
                    value={filter}
                    onChange={setFilter}
                    options={[
                      { value: "all", label: `All (${data.items.length})` },
                      { value: "unread", label: `Unread (${data.unread})` },
                    ]}
                  />
                </View>
              </View>
              {data.unread > 0 ? (
                <Button
                  variant="secondary"
                  label="Mark all as read"
                  icon={<CheckCheck size={16} color={colors.foreground} />}
                  loading={mark.isPending}
                  onPress={() => mark.mutate({ all: true })}
                />
              ) : null}
              {mark.isError ? <Alert tone="danger">{mark.error.message}</Alert> : null}
              {shown.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={<Bell size={24} color={colors.mutedForeground} />}
                    title={filter === "unread" ? "All caught up" : "No alerts yet"}
                    description="Seat changes, roll calls, gate passes and payment updates show up here."
                  />
                </Card>
              ) : (
                <View style={{ gap: SPACING.sm }}>
                  {shown.map((n) => (
                    <Pressable
                      key={n.id}
                      onPress={() => openItem(n)}
                      accessibilityRole="button"
                      accessibilityLabel={`${n.isRead ? "" : "Unread. "}${n.title}. ${n.message}`}
                      style={({ pressed }) => [
                        styles.item,
                        {
                          backgroundColor: pressed ? colors.subtle : n.isRead ? colors.card : colors.brandSoft,
                          borderColor: n.isRead ? colors.border : colors.brandBorder,
                        },
                      ]}
                    >
                      <View style={styles.itemTop}>
                        <Text style={[TYPE.bodyStrong, styles.flex, { color: colors.foreground }]} numberOfLines={2}>
                          {n.title}
                        </Text>
                        {!n.isRead ? <Badge tone="brand" dot>New</Badge> : null}
                      </View>
                      {n.message ? <Text style={[TYPE.body, { color: colors.foreground }]}>{n.message}</Text> : null}
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{formatSavedAgo(n.createdAt) ?? "Time not set"}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  top: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  item: { borderWidth: 1, borderRadius: 16, padding: SPACING.md, gap: 4, minHeight: 56 },
  itemTop: { flexDirection: "row", alignItems: "flex-start", gap: SPACING.sm },
});
