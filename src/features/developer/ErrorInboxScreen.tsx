/**
 * /developer: error inbox (web: ErrorInboxView). Errors from every role, grouped by kind; search, status and
 * server/browser filters; tap one for its details. `?fp=<fingerprint>` (link in the DEV_ERROR alert) opens that
 * error directly.
 */
import { useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { BookOpen, Bug, RefreshCw } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, ListRow, QueryState, Screen, Segmented, Skeleton, WithInfo } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useErrorInbox } from "./api";
import { roleName, when } from "./logic";
import { FINGERPRINT_RE, type ErrorGroup, type KindFilter, type StatusFilter } from "./schemas";

export function ErrorInboxScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const params = useLocalSearchParams<{ fp?: string }>();
  const [status, setStatus] = useState<StatusFilter>("open");
  const [kind, setKind] = useState<KindFilter>("all");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const query = useErrorInbox(status, kind, q);

  // Debounce the search like the web (300 ms).
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim().slice(0, 100)), text ? 300 : 0);
    return () => clearTimeout(t);
  }, [text]);

  // Link from the DEV_ERROR alert: /developer?fp=… opens that error once.
  const opened = useRef<string | null>(null);
  useEffect(() => {
    const fp = typeof params.fp === "string" ? params.fp : null;
    if (!fp || opened.current === fp || !FINGERPRINT_RE.test(fp)) return;
    opened.current = fp;
    router.push(to(`errors/${fp}`));
  }, [params.fp, to]);

  return (
    <Screen onRefresh={() => query.refetch()}>
      <WithInfo label="Errors" info={{ text: "Secrets are removed before saving. Errors are kept for 30 days." }}>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Every error any role hits, with the request that caused it.</Text>
      </WithInfo>
      <Field label="Search messages">
        <Input value={text} onChangeText={setText} placeholder="Error message" autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
      </Field>
      <Field label="Status">
        <Segmented<StatusFilter>
          value={status}
          onChange={setStatus}
          options={[
            { value: "open", label: "Open" },
            { value: "fixed", label: "Fixed" },
            { value: "ignored", label: "Ignored" },
            { value: "all", label: "All" },
          ]}
        />
      </Field>
      <Field label="Where">
        <Segmented<KindFilter>
          value={kind}
          onChange={setKind}
          options={[
            { value: "all", label: "All" },
            { value: "server", label: "Server" },
            { value: "client", label: "Browser" },
          ]}
        />
      </Field>
      <Button
        variant="secondary"
        label="Refresh"
        icon={<RefreshCw size={16} color={colors.foreground} />}
        loading={query.isFetching && !query.isLoading}
        onPress={() => void query.refetch()}
      />

      <QueryState query={query} skeleton={<Skeleton lines={4} height={88} />}>
        {(data) => (
          <>
            {!data.ready ? (
              <Alert tone="warning" title="Database update needed">
                The inbox needs the 20261219_error_inbox.sql migration. Until then errors are only in the Vercel logs.
              </Alert>
            ) : null}
            {data.groups.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<Bug size={22} color={colors.mutedForeground} />}
                  title={status === "open" ? "No open errors" : "No errors here"}
                  description="New errors appear here and you get a notification."
                />
              </Card>
            ) : (
              <View style={{ gap: SPACING.sm }}>
                {data.groups.map((g) => (
                  <GroupRow key={g.fingerprint} group={g} roles={data.roles[g.fingerprint] ?? []} onPress={() => router.push(to(`errors/${g.fingerprint}`))} />
                ))}
              </View>
            )}
          </>
        )}
      </QueryState>

      <ListRow label="How it works" hint="Reading an error and closing it." icon={<BookOpen size={18} color={colors.primary} />} onPress={() => router.push(to("help"))} />
    </Screen>
  );
}

function GroupRow({ group: g, roles, onPress }: { group: ErrorGroup; roles: string[]; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${g.message}. ${g.count} times. ${g.kind === "server" ? "Server" : "Browser"}. Last ${when(g.lastSeen)}`}
      accessibilityHint="Opens the error details"
      style={({ pressed }) => ({
        padding: SPACING.lg,
        gap: SPACING.sm,
        borderRadius: RADII.card,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.subtle : colors.card,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACING.md }}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]} numberOfLines={4}>
          {g.message}
        </Text>
        <Badge tone={g.count >= 10 ? "red" : "neutral"}>{`${g.count}×`}</Badge>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Badge tone={g.kind === "server" ? "blue" : "brand"}>{g.kind === "server" ? "Server" : "Browser"}</Badge>
        {g.status !== "open" ? <Badge tone={g.status === "fixed" ? "green" : "neutral"}>{g.status === "fixed" ? "Fixed" : "Ignored"}</Badge> : null}
        {roles.map((r) => (
          <Badge key={r}>{roleName(r)}</Badge>
        ))}
      </View>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={2}>
        {g.path || "No page"} · last {when(g.lastSeen)}
      </Text>
    </Pressable>
  );
}
