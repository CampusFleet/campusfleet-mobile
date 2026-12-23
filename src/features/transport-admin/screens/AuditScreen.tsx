/**
 * Audit log (web /transport-admin/audit, AuditLogView): who changed what, by name and role, newest first.
 * Search, role chips, action picker, date range; 50 per page with "Load more"; tap a row for before / after.
 * GET /api/audit-logs?q=&role=&action=&from=&to=&cursor=&limit=50.
 */
import { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useInfiniteQuery } from "@tanstack/react-query";
import { History } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { taKeys } from "../api";
import { Chips, OptionPicker, SearchField } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import { ACTION_CODES, describeAction, ROLE_LABELS, roleLabel } from "../lib/audit-actions";
import { formatDateTime, isDate } from "../lib/format";

interface AuditRow {
  id: string;
  actor: { name: string; email: string | null; role: string; userId: string | null };
  action: string;
  entity: string | null;
  entityId: string | null;
  oldValue: unknown;
  newValue: unknown;
  reason: string | null;
  createdAt: string | null;
}
const pretty = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v, null, 2));
const entityLabel = (e: string | null) => (e ? e.replace(/[_\-.]+/g, " ").trim().replace(/^./, (c) => c.toUpperCase()) : "");
const roleTone = (r: string): "brand" | "blue" | "amber" | "green" | "neutral" =>
  r === "admin" ? "brand" : r === "transport_admin" || r === "transport_manager" ? "blue" : r === "conductor" || r === "driver" ? "amber" : r === "teacher" || r === "student" ? "green" : "neutral";

export function AuditScreen() {
  const { colors } = useTheme();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [role, setRole] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [open, setOpen] = useState<AuditRow | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const fromOk = !from || isDate(from);
  const toOk = !to || isDate(to);
  const badRange = Boolean(from && to && from > to);
  const filters = useMemo(() => ({ q: debounced.trim(), role, action, from: fromOk ? from : "", to: toOk ? to : "" }), [debounced, role, action, from, to, fromOk, toOk]);
  const query = useInfiniteQuery({
    queryKey: taKeys.audit(JSON.stringify(filters)),
    enabled: !badRange,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.get<{ rows: AuditRow[]; nextCursor: string | null }>("/api/audit-logs", { query: { ...filters, cursor: pageParam, limit: 50 } }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    meta: { persist: false },
  });
  const rows = query.data?.pages.flatMap((p) => p.rows) ?? [];
  const has = Boolean(filters.q || role || action || filters.from || filters.to);
  return (
    <Screen onRefresh={() => query.refetch()}>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Every change, with the name and role of the person who made it. Times are IST.</Text>
      <SearchField value={q} onChange={setQ} placeholder="Name, email, record or reason" label="Search the audit log" />
      <Chips label="Role" value={role} onChange={setRole} options={[{ value: "", label: "All roles" }, ...Object.entries(ROLE_LABELS).filter(([k]) => k !== "unknown" && k !== "owner").map(([value, label]) => ({ value, label }))]} />
      <OptionPicker
        label="Action"
        value={action}
        onChange={setAction}
        searchable
        options={[{ value: "", label: "All actions" }, ...Object.entries(ACTION_CODES).sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }))]}
      />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="From" hint="YYYY-MM-DD" error={fromOk ? null : "Use YYYY-MM-DD"}>
            <Input value={from} onChangeText={setFrom} keyboardType="numbers-and-punctuation" maxLength={10} />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="To" hint="YYYY-MM-DD" error={toOk ? null : "Use YYYY-MM-DD"}>
            <Input value={to} onChangeText={setTo} keyboardType="numbers-and-punctuation" maxLength={10} />
          </Field>
        </View>
      </View>
      {has ? <Button variant="ghost" label="Clear filters" onPress={() => (setQ(""), setRole(""), setAction(""), setFrom(""), setTo(""))} /> : null}
      {badRange ? <Alert tone="warning">The start date is after the end date.</Alert> : null}
      {!badRange ? (
        <QueryState query={query as any}>
          {() =>
            rows.length === 0 ? (
              <Card>
                <EmptyState icon={<History size={22} color={colors.mutedForeground} />} title={has ? "Nothing matches" : "No changes recorded yet"} description={has ? "Try other filters." : "Changes appear here as people use CampusFleet."} />
              </Card>
            ) : (
              <>
                {rows.map((r) => (
                  <Pressable key={r.id} onPress={() => setOpen(r)} accessibilityRole="button" accessibilityLabel={`${r.actor.name}, ${describeAction(r.action)}, ${formatDateTime(r.createdAt)}`}>
                    <Card>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{r.actor.name}</Text>
                        <Badge tone={roleTone(r.actor.role)}>{roleLabel(r.actor.role)}</Badge>
                      </View>
                      <Text style={[TYPE.body, { color: colors.foreground }]}>{describeAction(r.action)}</Text>
                      {r.entity || r.entityId ? (
                        <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                          {entityLabel(r.entity) || "Record"}
                          {r.entityId ? ` · ${r.entityId}` : ""}
                        </Text>
                      ) : null}
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{formatDateTime(r.createdAt)}</Text>
                    </Card>
                  </Pressable>
                ))}
                {query.hasNextPage ? <Button variant="secondary" label="Load more" loading={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()} /> : null}
              </>
            )
          }
        </QueryState>
      ) : null}
      <FormSheet open={open != null} title={open ? describeAction(open.action) : "Change"} onClose={() => setOpen(null)}>
        {open ? (
          <>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
              {open.actor.name} ({roleLabel(open.actor.role)}){open.actor.email ? ` · ${open.actor.email}` : ""} · {formatDateTime(open.createdAt)}
            </Text>
            {open.reason ? <Alert tone="info" title="Reason">{open.reason}</Alert> : null}
            {[
              ["Before", open.oldValue],
              ["After", open.newValue],
            ].map(([label, v]) => (
              <View key={label as string} style={{ gap: 4 }}>
                <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>{label as string}</Text>
                <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, backgroundColor: colors.subtle }}>
                  <Text style={{ fontFamily: Platform.OS === "ios" ? "Courier" : "monospace", fontSize: 12, color: colors.foreground }} selectable>
                    {pretty(v) || "Nothing recorded"}
                  </Text>
                </View>
              </View>
            ))}
          </>
        ) : null}
      </FormSheet>
    </Screen>
  );
}
