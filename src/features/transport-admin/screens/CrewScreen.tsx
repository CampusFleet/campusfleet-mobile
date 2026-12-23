/**
 * Bus crew (web /transport-admin/crew, CrewAssignmentView): the regular driver and conductor of each bus.
 * Choosing someone already on another bus moves them (the sheet says so); "Also change today's runs" updates
 * today's runs that have not started. POST /api/transport-manager/fleet-plan { action: "CREW" }.
 */
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { BusFront } from "lucide-react-native";
import { Alert, Badge, Card, EmptyState, QueryState, Screen, Stat } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useFleetPlan, useFleetPlanAction } from "../api";
import { Chips, errorText, OptionPicker, SearchField, ToggleRow, useFlash, usePaged } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import type { FleetPlan, PlanBus, PlanStaff } from "../types";

type Filter = "ALL" | "MISSING" | "COMPLETE";

export function CrewScreen() {
  const q = useFleetPlan();
  return (
    <Screen onRefresh={() => q.refetch()}>
      <QueryState query={q}>{(plan) => <CrewBody plan={plan} />}</QueryState>
    </Screen>
  );
}

function CrewBody({ plan }: { plan: FleetPlan }) {
  const { colors } = useTheme();
  const [flash, show] = useFlash();
  const save = useFleetPlanAction();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [editing, setEditing] = useState<PlanBus | null>(null);
  const [driverId, setDriverId] = useState("");
  const [conductorId, setConductorId] = useState("");
  const [applyToday, setApplyToday] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const person = (id: string | null) => plan.staff.find((s) => s.id === id) || null;
  const busOf = (staffId: string, except?: number) => plan.buses.find((b) => b.id !== except && (b.driverId === staffId || b.conductorId === staffId)) || null;
  const routeName = (id: string | null) => plan.routes.find((r) => r.id === id)?.name ?? "No route";
  const drivers = plan.staff.filter((s) => s.role === "driver");
  const conductors = plan.staff.filter((s) => s.role === "conductor");
  const inService = plan.buses.filter((b) => b.status !== "MAINTENANCE" && b.status !== "INACTIVE");
  const missing = inService.filter((b) => !b.driverId || !b.conductorId);
  const free = plan.staff.filter((s) => !busOf(s.id));
  const shown = useMemo(() => {
    const s = query.trim().toLowerCase();
    return inService
      .filter((b) => (filter === "ALL" ? true : filter === "MISSING" ? !b.driverId || !b.conductorId : b.driverId && b.conductorId))
      .filter((b) => !s || `bus ${b.number} ${person(b.driverId)?.name || ""} ${person(b.conductorId)?.name || ""} ${routeName(b.routeId)}`.toLowerCase().includes(s))
      .sort((a, b) => Number(Boolean(a.driverId && a.conductorId)) - Number(Boolean(b.driverId && b.conductorId)) || a.number - b.number);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, query, filter]);
  const paged = usePaged(shown, 30);
  const sameName = (name: string) => plan.staff.filter((x) => x.name === name).length > 1;
  const option = (s: PlanStaff) => {
    const on = editing ? busOf(s.id, editing.id) : null;
    const who = s.loginEmail ? s.loginEmail : "no login";
    return { value: s.id, label: s.name, hint: `${sameName(s.name) || !s.loginEmail ? `${who} · ` : ""}${on ? `now on Bus ${on.number}` : "free"}` };
  };
  const open = (b: PlanBus) => {
    setEditing(b);
    setDriverId(b.driverId || "");
    setConductorId(b.conductorId || "");
    setApplyToday(true);
    setError(null);
  };
  const moves = editing
    ? [driverId, conductorId]
        .filter(Boolean)
        .map((id) => ({ who: person(id)?.name || "Staff", from: busOf(id, editing.id), id }))
        .filter((m) => m.from)
    : [];
  const pendingRuns = editing ? editing.today.filter((r) => r.status === "SCHEDULED" || r.status === "DELAYED") : [];
  const startedRuns = editing ? editing.today.filter((r) => r.status === "IN_PROGRESS") : [];
  const unchanged = editing ? (editing.driverId || "") === driverId && (editing.conductorId || "") === conductorId : true;
  const submit = () => {
    if (!editing) return;
    if (driverId && driverId === conductorId) return setError("Choose a different person for the conductor.");
    save.mutate(
      { action: "CREW", busId: editing.id, driverId: driverId || null, conductorId: conductorId || null, applyToday },
      {
        onSuccess: (r: any) => {
          show(
            `Saved Bus ${editing.number}.` +
              (applyToday && r?.runsUpdated ? ` ${r.runsUpdated} of today's runs updated.` : "") +
              (r?.otherRunsChanged ? ` ${r.otherRunsChanged} run${r.otherRunsChanged === 1 ? "" : "s"} on other buses changed.` : "")
          );
          setEditing(null);
        },
        onError: (e) => setError(errorText(e)),
      }
    );
  };
  return (
    <>
      {flash}
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>The regular driver and conductor of each bus. Every run of the bus uses them.</Text>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Stat label="In service" value={inService.length} />
        <Stat label="Fully crewed" value={inService.length - missing.length} tone="success" />
        <Stat label="Missing crew" value={missing.length} tone={missing.length ? "danger" : "default"} />
      </View>
      {!plan.ready ? <Alert tone="warning" title="Database update needed">Standing crew needs the fleet plan database update. Until it is applied, changes cannot be saved.</Alert> : null}
      <SearchField value={query} onChange={setQuery} placeholder="Bus, driver, conductor or route" />
      <Chips<Filter>
        label="Filter buses"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "ALL", label: "All", count: inService.length },
          { value: "MISSING", label: "Missing crew", count: missing.length },
          { value: "COMPLETE", label: "Fully crewed", count: inService.length - missing.length },
        ]}
      />
      {shown.length === 0 ? (
        <Card>
          <EmptyState icon={<BusFront size={22} color={colors.mutedForeground} />} title="No buses match" description="Try another search or filter." />
        </Card>
      ) : (
        paged.items.map((b) => {
          const d = person(b.driverId);
          const c = person(b.conductorId);
          const tone = d && c ? "green" : d || c ? "amber" : "red";
          return (
            <Pressable key={b.id} onPress={() => open(b)} accessibilityRole="button" accessibilityLabel={`Bus ${b.number}, driver ${d?.name || "not assigned"}, conductor ${c?.name || "not assigned"}`} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
              <Card>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>Bus {b.number}</Text>
                    <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{routeName(b.routeId)}</Text>
                  </View>
                  <Badge tone={tone} dot>
                    {d && c ? "Crewed" : d || c ? "Part crewed" : "No crew"}
                  </Badge>
                </View>
                <View style={{ flexDirection: "row", gap: 12 }}>
                  {[
                    ["Driver", d],
                    ["Conductor", c],
                  ].map(([label, p]) => {
                    const s = p as PlanStaff | null;
                    return (
                      <View key={label as string} style={{ flex: 1 }}>
                        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{label as string}</Text>
                        <Text style={[TYPE.bodyStrong, { color: s ? colors.foreground : colors.danger }]} numberOfLines={1}>
                          {s?.name || "Not assigned"}
                        </Text>
                        {s ? (
                          <Text style={[TYPE.label, { color: s.loginEmail ? colors.mutedForeground : colors.warning }]} numberOfLines={1}>
                            {s.loginEmail || "No login linked"}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              </Card>
            </Pressable>
          );
        })
      )}
      {paged.more}
      {free.length > 0 ? (
        <Card>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Staff without a bus</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {free.map((s) => (
              <Badge key={s.id}>{`${s.name} · ${s.role === "driver" ? "Driver" : "Conductor"}`}</Badge>
            ))}
          </View>
        </Card>
      ) : null}

      <FormSheet
        open={editing != null}
        title={editing ? `Bus ${editing.number}: crew` : "Crew"}
        onClose={() => setEditing(null)}
        primaryLabel="Save crew"
        onPrimary={submit}
        primaryLoading={save.isPending}
        primaryDisabled={!plan.ready || unchanged || (Boolean(driverId) && driverId === conductorId)}
      >
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <OptionPicker label="Driver" value={driverId} onChange={setDriverId} searchable options={[{ value: "", label: "Not assigned" }, ...drivers.map(option)]} />
        <OptionPicker
          label="Conductor"
          value={conductorId}
          onChange={setConductorId}
          searchable
          error={driverId && driverId === conductorId ? "Choose a different person" : null}
          options={[{ value: "", label: "Not assigned" }, ...conductors.map(option)]}
        />
        {[person(driverId), person(conductorId)]
          .filter((p): p is PlanStaff => Boolean(p))
          .map((p) => (
            <Text key={p.id} style={[TYPE.label, { color: colors.mutedForeground }]}>
              {p.name} · {p.phone || "Phone not set"}
              {p.role === "driver" ? ` · Licence ${p.licenseNo || "not set"}` : ""}
            </Text>
          ))}
        <ToggleRow
          label="Also change today's runs"
          description={`${pendingRuns.length ? `${pendingRuns.length} run${pendingRuns.length === 1 ? "" : "s"} of this bus today (${pendingRuns.map((r) => r.start || r.shift).join(", ")}).` : "This bus has no runs left today."} Runs already under way are not changed.`}
          value={applyToday}
          onChange={setApplyToday}
        />
        {moves.length > 0 || startedRuns.length > 0 ? (
          <Alert tone="warning" title="What else changes">
            {[
              ...moves.map(
                (m) => `${m.who} moves from Bus ${m.from!.number} to Bus ${editing?.number}. Bus ${m.from!.number} will need a new ${m.from!.driverId === m.id ? "driver" : "conductor"}.`
              ),
              startedRuns.length ? `The run under way now (${startedRuns.map((r) => r.shift).join(", ")}) keeps its current crew until it ends.` : "",
            ]
              .filter(Boolean)
              .join("\n")}
          </Alert>
        ) : null}
      </FormSheet>
    </>
  );
}
