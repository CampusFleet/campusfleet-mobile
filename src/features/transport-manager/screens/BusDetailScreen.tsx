/**
 * /transport-manager/buses/[busId]: one bus (web BusCommandCenterView). Sections: Overview, Live camera,
 * Alerts, Recordings, Roster. `?tab=` and `?date=`/`?at=` (recordings) work like the web links. Polls every 15 s.
 */
import { useMemo, useState } from "react";
import { Stack } from "expo-router";
import { StyleSheet, View } from "react-native";
import { ShieldCheck, Users } from "lucide-react-native";
import { Badge, Card, EmptyState, Field, Input, QueryState, Screen, Skeleton, Stat } from "@/components/ui";
import { RADII } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useBusDetail } from "../api";
import { IncidentCard } from "../components/IncidentCard";
import { BadgeRow, Body, ChipTabs, Muted, StatCell, StatGrid } from "../components/kit";
import { timeIst } from "../format";
import type { BusMonitorDetail } from "../schemas";
import { LiveTab, RecordingsTab } from "./bus/MediaTabs";
import { OverviewTab } from "./bus/OverviewTab";

export type MonitorTab = "overview" | "live" | "alerts" | "recordings" | "roster";
const TABS = new Set<MonitorTab>(["overview", "live", "alerts", "recordings", "roster"]);

export function BusDetailScreen({ busId, tab, date, at }: { busId: number; tab?: string; date?: string; at?: string }) {
  const q = useBusDetail(busId);
  const initial: MonitorTab = tab && TABS.has(tab as MonitorTab) ? (tab as MonitorTab) : "overview";
  if (!Number.isInteger(busId) || busId <= 0) {
    return (
      <Screen>
        <EmptyState icon={<ShieldCheck size={22} />} title="Bus not found" description="This link does not point to a bus." />
      </Screen>
    );
  }
  return (
    <Screen onRefresh={() => q.refetch()}>
      <QueryState query={q} skeleton={<Skeleton lines={4} height={110} />}>
        {(d) => (
          <>
            <Stack.Screen options={{ title: `Bus ${d.bus.busNumber}` }} />
            <BusBody detail={d} initialTab={initial} date={date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined} at={at && /^\d{2}:\d{2}$/.test(at) ? at : undefined} />
          </>
        )}
      </QueryState>
    </Screen>
  );
}

function BusBody({ detail, initialTab, date, at }: { detail: BusMonitorDetail; initialTab: MonitorTab; date?: string; at?: string }) {
  const [tab, setTab] = useState<MonitorTab>(initialTab);
  const openAlerts = detail.incidents.filter((i) => i.status !== "RESOLVED").length;
  const gpsLive = Boolean(detail.gps && detail.gps.ageSeconds <= 180);
  const boarded = detail.roster.filter((r) => r.status === "BOARDED" || r.status === "ALIGHTED").length;
  const m = detail.mdvr;
  return (
    <>
      <Body>{`Route: ${detail.bus.routeName || "Not set"} · Driver: ${detail.crew.driverName || "Not set"}`}</Body>
      <BadgeRow>
        <Badge>{detail.bus.registrationNo || "Registration not set"}</Badge>
        <Badge tone={gpsLive ? "green" : "neutral"} dot={gpsLive}>{gpsLive ? `GPS live · ${Math.round(detail.gps!.speedKmh)} km/h` : "No GPS"}</Badge>
        {openAlerts > 0 ? <Badge tone="red">{`${openAlerts} open alert${openAlerts > 1 ? "s" : ""}`}</Badge> : null}
      </BadgeRow>
      <StatGrid>
        <StatCell><Stat label={m?.voltageV != null ? `Recorder · ${m.voltageV.toFixed(1)} V` : "Recorder"} value={m ? `#${m.deviceIdNo}` : "Not set"} /></StatCell>
        <StatCell>
          <Stat
            label={m?.sdUsedGb != null && m?.sdTotalGb != null ? `4G · SD ${m.sdUsedGb.toFixed(1)}/${m.sdTotalGb.toFixed(0)} GB` : "4G signal"}
            value={m?.signalDbm != null ? `${m.signalDbm} dBm` : "Not set"}
          />
        </StatCell>
        <StatCell><Stat label={`Face ID today · ${detail.captureStats.unauthorized} unknown`} value={`${detail.captureStats.matched}/${detail.captureStats.total}`} /></StatCell>
        <StatCell><Stat label={`Open alerts · ${detail.incidents.length} recorded`} value={openAlerts} tone={openAlerts ? "danger" : "default"} /></StatCell>
        <StatCell><Stat label="Boarded / booked today" value={`${boarded}/${detail.roster.length}`} /></StatCell>
      </StatGrid>
      {!detail.migrationReady ? <Muted>Recorder settings need a database update (20261130_mdvr_device_config.sql).</Muted> : null}
      <ChipTabs<MonitorTab>
        label="Bus sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: "overview", label: "Overview" },
          { value: "live", label: "Live camera" },
          { value: "alerts", label: `Alerts (${openAlerts})` },
          { value: "recordings", label: "Recordings" },
          { value: "roster", label: `Roster (${detail.roster.length})` },
        ]}
      />
      {tab === "overview" ? <OverviewTab detail={detail} /> : null}
      {tab === "live" ? <LiveTab detail={detail} /> : null}
      {tab === "recordings" ? <RecordingsTab detail={detail} initialDate={date} highlightAt={at} /> : null}
      {tab === "alerts" ? <AlertsTab detail={detail} /> : null}
      {tab === "roster" ? <RosterTab detail={detail} /> : null}
    </>
  );
}

function AlertsTab({ detail }: { detail: BusMonitorDetail }) {
  const { colors } = useTheme();
  if (detail.incidents.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<ShieldCheck size={22} color={colors.mutedForeground} />}
          title="No security alerts"
          description={`Bus ${detail.bus.busNumber} has no recent Face ID, wrong-bus, or intruder incidents.`}
        />
      </Card>
    );
  }
  return (
    <>
      {detail.incidents.map((inc) => (
        <IncidentCard key={inc.id} incident={inc} showBusLink={false} resolveNote={`Resolved from Bus ${detail.bus.busNumber} Monitor.`} />
      ))}
    </>
  );
}

type RosterFilter = "ALL" | "BOARDED" | "ASSIGNED" | "ALIGHTED" | "ABSENT";
const ROSTER_LABEL: Record<string, string> = { BOARDED: "Boarded", ASSIGNED: "Waiting", ALIGHTED: "Alighted", ABSENT: "Absent", NO_SHOW: "No show" };

function RosterTab({ detail }: { detail: BusMonitorDetail }) {
  const { colors } = useTheme();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RosterFilter>("ALL");
  const roster = detail.roster;
  const n = (s: string) => roster.filter((r) => r.status === s).length;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return roster.filter((r) => {
      if (filter !== "ALL" && r.status !== filter) return false;
      if (!q) return true;
      return [r.studentName, r.studentCode, r.stopName, r.chosenSeat].some((v) => (v || "").toLowerCase().includes(q));
    });
  }, [roster, query, filter]);
  return (
    <Card>
      <Body strong>{`Today's boarding roster · Bus ${detail.bus.busNumber}`}</Body>
      <Muted>{`${roster.filter((r) => r.status === "BOARDED" || r.status === "ALIGHTED").length} boarded out of ${roster.length} reservations`}</Muted>
      <Field label="Search passengers">
        <Input value={query} onChangeText={setQuery} placeholder="Student, ID, stop or seat" autoCorrect={false} autoCapitalize="none" />
      </Field>
      <ChipTabs<RosterFilter>
        label="Status"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "ALL", label: `All (${roster.length})` },
          { value: "BOARDED", label: `Boarded (${n("BOARDED")})` },
          { value: "ASSIGNED", label: `Waiting (${n("ASSIGNED")})` },
          { value: "ALIGHTED", label: `Alighted (${n("ALIGHTED")})` },
          { value: "ABSENT", label: `Absent (${n("ABSENT")})` },
        ]}
      />
      {shown.length === 0 ? (
        <EmptyState
          icon={<Users size={22} color={colors.mutedForeground} />}
          title="No passengers match"
          description={roster.length === 0 ? "No reservations for this bus today." : "Clear the search or pick another status."}
        />
      ) : (
        shown.map((r) => (
          <View key={r.id} style={[styles.row, { borderColor: colors.border }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Body strong numberOfLines={1}>{`${r.studentName || "Not set"}${r.studentCode ? ` (${r.studentCode})` : ""}`}</Body>
              <Muted numberOfLines={1}>{[r.shiftStart, r.shiftName, r.stopName].filter(Boolean).join(" · ") || "Not set"}</Muted>
              <BadgeRow>
                {r.chosenSeat ? <Badge tone="blue">{`Seat ${r.chosenSeat}`}</Badge> : null}
                {r.boardedAt ? <Muted>{`Boarded ${timeIst(r.boardedAt)}`}</Muted> : null}
                {r.lastSeenAt ? <Muted>{`Seen ${timeIst(r.lastSeenAt)}`}</Muted> : null}
              </BadgeRow>
            </View>
            <Badge tone={r.status === "BOARDED" ? "green" : r.status === "ALIGHTED" ? "blue" : r.status === "ABSENT" || r.status === "NO_SHOW" ? "amber" : "neutral"}>
              {ROSTER_LABEL[r.status] ?? r.status}
            </Badge>
          </View>
        ))
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 8, borderWidth: 1, borderRadius: RADII.control, padding: 10 },
});
