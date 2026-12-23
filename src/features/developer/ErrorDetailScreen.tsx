/**
 * /developer/errors/:fingerprint: one error group with its latest 25 occurrences (web: the details sheet of
 * ErrorInboxView). Pick an occurrence to see its request, user, role, stack and server log lines. "Share" puts the
 * same bug report text as the web's "Copy" into the system share sheet (copy from there). Mark fixed / Ignore /
 * Reopen change the status (audited on the server).
 */
import { useState } from "react";
import { Alert as RNAlert, Platform, ScrollView, Share, Text, View } from "react-native";
import { ChevronLeft, ChevronRight, Share2 } from "lucide-react-native";
import { Alert, Badge, Button, Card, IconButton, QueryState, Screen, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { KeyValues } from "@/features/engineer/components/kit";
import { useErrorDetail, useSetErrorStatus } from "./api";
import { reportText, roleName, when } from "./logic";
import { FINGERPRINT_RE, type ErrorDetail, type ErrorEvent } from "./schemas";

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });

export function ErrorDetailScreen({ fingerprint }: { fingerprint: string }) {
  const valid = FINGERPRINT_RE.test(fingerprint);
  const query = useErrorDetail(valid ? fingerprint : "");
  if (!valid) {
    return (
      <Screen>
        <Alert tone="danger" title="Invalid error id">
          This link does not point to an error. Open the inbox and pick one.
        </Alert>
      </Screen>
    );
  }
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryState query={query} skeleton={<Skeleton lines={3} height={120} />}>
        {(d) => <Detail detail={d} />}
      </QueryState>
    </Screen>
  );
}

function Detail({ detail }: { detail: ErrorDetail }) {
  const { colors } = useTheme();
  const [idx, setIdx] = useState(0);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const setStatus = useSetErrorStatus();
  const { group, events } = detail;
  const ev = events[Math.min(idx, Math.max(0, events.length - 1))] ?? null;

  const change = (next: "open" | "fixed" | "ignored") =>
    setStatus.mutate(
      { fingerprint: group.fingerprint, status: next },
      {
        onSuccess: () =>
          setMessage({ tone: "success", text: next === "fixed" ? "Marked fixed. It reopens if it happens again." : next === "ignored" ? "Ignored. No more alerts for it." : "Reopened." }),
        onError: (e) => setMessage({ tone: "danger", text: e.message }),
      }
    );

  const confirmIgnore = () =>
    RNAlert.alert("Ignore this error?", "You get no more alerts for it. You can reopen it later.", [
      { text: "Cancel", style: "cancel" },
      { text: "Ignore", style: "destructive", onPress: () => change("ignored") },
    ]);

  const share = () => {
    if (ev) void Share.share({ message: reportText(group, ev) });
  };

  const hasBody = Boolean(ev?.extra && "body" in ev.extra);
  const otherExtra = ev?.extra ? Object.fromEntries(Object.entries(ev.extra).filter(([k]) => k !== "body")) : {};

  return (
    <>
      <View style={{ gap: 4 }}>
        <Text style={[TYPE.sectionTitle, { color: colors.foreground }]} selectable>
          {group.message}
        </Text>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
          {group.count} times · {detail.usersHit} {detail.usersHit === 1 ? "person" : "people"} · first {when(group.firstSeen)} · last {when(group.lastSeen)}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Badge tone={group.kind === "server" ? "blue" : "brand"}>{group.kind === "server" ? "Server" : "Browser"}</Badge>
          <Badge tone={group.status === "open" ? "amber" : group.status === "fixed" ? "green" : "neutral"}>
            {group.status === "open" ? "Open" : group.status === "fixed" ? "Fixed" : "Ignored"}
          </Badge>
        </View>
      </View>

      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}

      <View style={{ gap: SPACING.sm }}>
        {group.status === "open" ? (
          <>
            <Button label="Mark fixed" loading={setStatus.isPending && setStatus.variables?.status === "fixed"} disabled={setStatus.isPending} onPress={() => change("fixed")} />
            <View style={{ flexDirection: "row", gap: SPACING.sm }}>
              <Button style={{ flex: 1 }} variant="secondary" label="Ignore" disabled={setStatus.isPending} onPress={confirmIgnore} />
              <Button style={{ flex: 1 }} variant="secondary" label="Share" icon={<Share2 size={16} color={colors.foreground} />} disabled={!ev} onPress={share} />
            </View>
          </>
        ) : (
          <View style={{ flexDirection: "row", gap: SPACING.sm }}>
            <Button style={{ flex: 1 }} variant="secondary" label="Share" icon={<Share2 size={16} color={colors.foreground} />} disabled={!ev} onPress={share} />
            <Button style={{ flex: 1 }} label="Reopen" loading={setStatus.isPending} onPress={() => change("open")} />
          </View>
        )}
      </View>

      {events.length > 1 && ev ? (
        <Card>
          <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Occurrence ({events.length} latest kept)</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm }}>
            <IconButton label="Newer occurrence" icon={<ChevronLeft size={18} color={colors.foreground} />} disabled={idx === 0} onPress={() => setIdx((i) => Math.max(0, i - 1))} />
            <View style={{ flex: 1, alignItems: "center" }} accessibilityLiveRegion="polite">
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
                {idx + 1} of {events.length}
              </Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground, textAlign: "center" }]}>
                {when(ev.createdAt)} · {ev.role ? roleName(ev.role) : "Signed out"}
              </Text>
            </View>
            <IconButton
              label="Older occurrence"
              icon={<ChevronRight size={18} color={colors.foreground} />}
              disabled={idx >= events.length - 1}
              onPress={() => setIdx((i) => Math.min(events.length - 1, i + 1))}
            />
          </View>
        </Card>
      ) : null}

      {ev ? (
        <>
          <Card>
            <KeyValues
              items={[
                ["Request", `${ev.method || ""} ${ev.path || "Not known"}`.trim()],
                ["Query", ev.query || "None"],
                ["Status", ev.status != null ? String(ev.status) : "Not known"],
                ["Who", ev.userId ? `${ev.userName || "Name not set"} (${ev.role ? roleName(ev.role) : "role not known"})` : "Signed out"],
                ["Campus", ev.campusId || "Not set"],
                ["Request id", ev.requestId || "Not known"],
                ["Deployment", [ev.deployment, ev.region].filter(Boolean).join(" · ") || "Not known"],
                ["Browser", ev.userAgent || "Not known"],
              ]}
            />
          </Card>
          {hasBody ? <Block title="Request body (secrets removed)" text={JSON.stringify(ev.extra!.body, null, 2)} wrap /> : null}
          {Object.keys(otherExtra).length > 0 ? <Block title="Details" text={JSON.stringify(otherExtra, null, 2)} wrap /> : null}
          <Block title="Stack" text={ev.stack || "No stack trace"} />
          <Block title="Server log of this request" text={ev.logs.length ? ev.logs.join("\n") : "No log lines"} />
        </>
      ) : (
        <Alert tone="info">No stored occurrences for this error (they are kept 30 days).</Alert>
      )}
    </>
  );
}

/** Monospace block; long lines scroll sideways unless `wrap`. */
function Block({ title, text, wrap }: { title: string; text: string; wrap?: boolean }) {
  const { colors } = useTheme();
  const body = (
    <Text selectable style={{ fontFamily: MONO, fontSize: 12, lineHeight: 17, color: colors.foreground }}>
      {text}
    </Text>
  );
  return (
    <View style={{ gap: 6 }}>
      <Text style={[TYPE.labelStrong, { color: colors.mutedForeground }]} accessibilityRole="header">
        {title}
      </Text>
      <View style={{ backgroundColor: colors.subtle, borderRadius: RADII.control, borderWidth: 1, borderColor: colors.border }}>
        {wrap ? (
          <View style={{ padding: SPACING.md }}>{body}</View>
        ) : (
          <ScrollView horizontal contentContainerStyle={{ padding: SPACING.md }} accessibilityLabel={title}>
            {body}
          </ScrollView>
        )}
      </View>
    </View>
  );
}
