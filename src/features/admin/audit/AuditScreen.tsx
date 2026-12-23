/**
 * Audit log (web: /admin/audit and /super-admin/audit, components/audit/AuditLogView.tsx): who changed what,
 * by name and role, newest first. Filters: text, role, action, IST date range. 50 rows per page.
 */
import { useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { ChevronDown, ChevronUp, History, RotateCcw, SearchX } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen, Skeleton, type Tone } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useAuditLog, type AuditFilters } from "../api";
import type { AuditPage, AuditRow } from "../schemas";
import { Muted, SearchInput, SelectField, formatDateTime, isDay } from "../shared/ui";
import { ACTION_CODES, ROLE_LABELS, describeAction, roleLabel } from "./actions";
import { entityLabel, pretty, relativeTime } from "./format";

const EMPTY: AuditFilters = { q: "", role: "", action: "", from: "", to: "" };
const ACTION_OPTIONS = Object.entries(ACTION_CODES).sort((a, b) => a[1].localeCompare(b[1]));
const ROLE_OPTIONS = Object.entries(ROLE_LABELS).filter(([k]) => k !== "unknown");

function roleTone(role: string): Tone {
  if (role === "admin" || role === "super_admin") return "brand";
  if (role === "transport_admin" || role === "transport_manager") return "blue";
  if (role === "conductor" || role === "driver") return "amber";
  if (role === "teacher" || role === "student") return "green";
  return "neutral";
}

export function AuditScreen() {
  const [filters, setFilters] = useState<AuditFilters>(EMPTY);
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === q ? f : { ...f, q })), 350);
    return () => clearTimeout(t);
  }, [q]);
  const fromBad = Boolean(filters.from && !isDay(filters.from));
  const toBad = Boolean(filters.to && !isDay(filters.to));
  const badRange = !fromBad && !toBad && Boolean(filters.from && filters.to && filters.from > filters.to);
  const valid = !fromBad && !toBad && !badRange;
  const query = useAuditLog({ ...filters, from: isDay(filters.from) ? filters.from : "", to: isDay(filters.to) ? filters.to : "" }, valid);
  const hasFilters = Boolean(filters.q.trim() || filters.role || filters.action || filters.from || filters.to);
  const { colors } = useTheme();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => setNow(Date.now()), [query.dataUpdatedAt]);

  const set = (key: keyof AuditFilters) => (v: string) => setFilters((f) => ({ ...f, [key]: v }));

  return (
    <Screen onRefresh={() => query.refetch()}>
      <View style={{ gap: SPACING.xs }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>Audit log</Text>
        <Muted>Who changed what, by name and role. Times are in IST.</Muted>
      </View>
      <SearchInput value={q} onChangeText={setQ} placeholder="Search name, email, record or reason" />
      <View style={{ flexDirection: "row", gap: SPACING.sm }}>
        <View style={{ flex: 1 }}>
          <Field label="Role">
            <SelectField
              accessibilityLabel="Role"
              value={filters.role}
              onChange={set("role")}
              placeholder="Any role"
              options={[{ value: "", label: "Any role" }, ...ROLE_OPTIONS.map(([value, label]) => ({ value, label }))]}
            />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Action">
            <SelectField
              accessibilityLabel="Action"
              value={filters.action}
              onChange={set("action")}
              placeholder="Any action"
              searchable
              options={[{ value: "", label: "Any action" }, ...ACTION_OPTIONS.map(([value, label]) => ({ value, label }))]}
            />
          </Field>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: SPACING.sm }}>
        <View style={{ flex: 1 }}>
          <Field label="From (YYYY-MM-DD)" error={fromBad ? "Use YYYY-MM-DD" : null}>
            <Input value={filters.from} onChangeText={set("from")} placeholder="2026-12-01" keyboardType="numbers-and-punctuation" maxLength={10} accessibilityLabel="From date" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="To (YYYY-MM-DD)" error={toBad ? "Use YYYY-MM-DD" : null}>
            <Input value={filters.to} onChangeText={set("to")} placeholder="2026-12-31" keyboardType="numbers-and-punctuation" maxLength={10} accessibilityLabel="To date" />
          </Field>
        </View>
      </View>
      {badRange ? <Alert tone="warning">The start date is after the end date.</Alert> : null}
      {hasFilters ? (
        <Button
          variant="secondary"
          label="Clear filters"
          icon={<RotateCcw size={16} color={colors.foreground} />}
          onPress={() => {
            setQ("");
            setFilters(EMPTY);
          }}
        />
      ) : null}

      {valid ? (
        <QueryState query={query} skeleton={<Skeleton lines={5} height={88} />}>
          {(data) => {
            const rows = (data as { pages: AuditPage[] }).pages.flatMap((p) => p.rows);
            if (rows.length === 0)
              return (
                <Card>
                  <EmptyState
                    icon={hasFilters ? <SearchX size={24} color={colors.mutedForeground} /> : <History size={24} color={colors.mutedForeground} />}
                    title={hasFilters ? "No changes match" : "No changes yet"}
                    description={hasFilters ? "Try other filters or clear them." : "Changes people make show here."}
                  />
                </Card>
              );
            return (
              <View style={{ gap: SPACING.sm }}>
                {rows.map((r) => (
                  <AuditItem key={r.id} row={r} now={now} />
                ))}
                {query.hasNextPage ? (
                  <Button variant="secondary" label="Load more" loading={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()} />
                ) : (
                  <Muted style={{ textAlign: "center" }}>End of the log for these filters.</Muted>
                )}
              </View>
            );
          }}
        </QueryState>
      ) : null}
    </Screen>
  );
}

function AuditItem({ row, now }: { row: AuditRow; now: number }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const hasOld = row.oldValue !== null && row.oldValue !== undefined;
  const hasNew = row.newValue !== null && row.newValue !== undefined;
  const hasDetails = hasOld || hasNew || Boolean(row.reason);
  const entity = entityLabel(row.entity);
  return (
    <Card>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{row.actor.name}</Text>
        <Badge tone={roleTone(row.actor.role)}>{roleLabel(row.actor.role)}</Badge>
      </View>
      {row.actor.email ? <Muted>{row.actor.email}</Muted> : null}
      <Text style={[TYPE.body, { color: colors.foreground }]}>{describeAction(row.action)}</Text>
      {entity || row.entityId ? (
        <Muted>
          {entity || "Record"}
          {row.entityId ? ` · ${row.entityId}` : ""}
        </Muted>
      ) : null}
      <Muted>
        {relativeTime(row.createdAt, now)} · {formatDateTime(row.createdAt)}
      </Muted>
      {hasDetails ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((v) => !v)}
          style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          <Text style={[TYPE.bodyStrong, { color: colors.primary }]}>{open ? "Hide changes" : "Show changes"}</Text>
          {open ? <ChevronUp size={16} color={colors.primary} /> : <ChevronDown size={16} color={colors.primary} />}
        </Pressable>
      ) : null}
      {open ? (
        <View style={{ gap: SPACING.sm }}>
          {row.reason ? (
            <Text style={[TYPE.body, { color: colors.foreground }]}>
              <Text style={[TYPE.labelStrong, { color: colors.mutedForeground }]}>Reason: </Text>
              {row.reason}
            </Text>
          ) : null}
          {hasOld || hasNew ? (
            <>
              <ValuePanel label="Before" value={row.oldValue} />
              <ValuePanel label="After" value={row.newValue} />
            </>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

function ValuePanel({ label, value }: { label: string; value: unknown }) {
  const { colors } = useTheme();
  const text = pretty(value);
  return (
    <View style={{ gap: 4 }}>
      <Muted>{label}</Muted>
      {text ? (
        <Text
          selectable
          style={{
            fontSize: 12,
            lineHeight: 18,
            color: colors.foreground,
            backgroundColor: colors.subtle,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: 12,
            padding: SPACING.md,
            fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }),
          }}
        >
          {text.length > 4000 ? `${text.slice(0, 4000)}\n…` : text}
        </Text>
      ) : (
        <Muted>Nothing recorded</Muted>
      )}
    </View>
  );
}
