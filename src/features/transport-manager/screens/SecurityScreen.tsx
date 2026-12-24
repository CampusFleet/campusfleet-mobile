/**
 * /transport-manager/security (web SecurityIncidentsCenterView): seat-check alerts and face-camera incidents with
 * proof photos and actions. `?tab=seats|door` like the web. Polls every 30 s while open.
 */
import { useMemo, useState } from "react";
import { router } from "expo-router";
import { Linking, View } from "react-native";
import { BarChart3, Camera, Eye, Radio, ShieldCheck } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Screen, SectionTitle, Skeleton, Stat, WithInfo } from "@/components/ui";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useFaceScans, useFleetSettings, useIncidents, useSeatAlerts } from "../api";
import { IncidentCard } from "../components/IncidentCard";
import { AuthImage, BadgeRow, Body, ChipTabs, Muted, PickerField, StatCell, StatGrid } from "../components/kit";
import { dateTimeIst } from "../format";
import type { FaceScan } from "../schemas";
import { SeatAlerts } from "./security/SeatAlerts";

type Tab = "seats" | "door";

export function SecurityScreen({ tab: initialTab }: { tab?: string }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const [tab, setTab] = useState<Tab>(initialTab === "door" ? "door" : "seats");
  const incidents = useIncidents();
  const seat = useSeatAlerts();
  const scans = useFaceScans();
  const settings = useFleetSettings();
  const faceOn = settings.data?.faceCamera ?? true;

  const stats = useMemo(() => {
    const alerts = seat.data?.alerts ?? [];
    const inc = incidents.data ?? [];
    const openSeats = alerts.filter((a) => a.status !== "RESOLVED");
    return {
      openSeats: openSeats.length,
      unmarked: openSeats.filter((a) => a.alertKind === "UNMARKED_RIDER").length,
      objects: openSeats.filter((a) => a.alertKind === "NON_HUMAN_OBJECT").length,
      door: inc.filter((i) => i.status !== "RESOLVED").length,
      resolved: alerts.filter((a) => a.status === "RESOLVED").length + inc.filter((i) => i.status === "RESOLVED").length,
    };
  }, [seat.data, incidents.data]);

  return (
    <Screen onRefresh={() => Promise.all([incidents.refetch(), seat.refetch(), scans.refetch(), settings.refetch()])}>
      <Body>Seat checks and face-camera alerts, with proof photos.</Body>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Button style={{ flexGrow: 1 }} variant="secondary" label="Live fleet" icon={<Radio size={16} color={colors.primary} />} onPress={() => router.push(to("live"))} />
        {faceOn ? <Button style={{ flexGrow: 1 }} variant="secondary" label="Face ID metrics" icon={<BarChart3 size={16} color={colors.primary} />} onPress={() => router.push(to("face-metrics"))} /> : null}
      </View>
      <StatGrid>
        <StatCell><Stat label="Unmarked riders" value={stats.unmarked} tone={stats.unmarked ? "danger" : "default"} /></StatCell>
        <StatCell><Stat label="Non-human / bag" value={stats.objects} tone={stats.objects ? "warning" : "default"} /></StatCell>
        <StatCell><Stat label="Face camera open" value={stats.door} tone={stats.door ? "danger" : "default"} /></StatCell>
        <StatCell><Stat label="Resolved" value={stats.resolved} tone="success" /></StatCell>
      </StatGrid>
      <ChipTabs<Tab>
        label="Security sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: "seats", label: `Seat checks (${stats.openSeats})` },
          { value: "door", label: `Face camera (${stats.door})` },
        ]}
      />
      {tab === "seats" ? (
        seat.data ? (
          <SeatAlerts alerts={seat.data.alerts} migrationRequired={seat.data.migrationRequired} />
        ) : seat.isError ? (
          <Alert tone="danger" title="Could not load seat alerts">{seat.error.message}</Alert>
        ) : (
          <Skeleton lines={2} height={160} />
        )
      ) : null}
      {tab === "door" ? (
        !faceOn ? (
          <Card>
            <EmptyState
              icon={<ShieldCheck size={22} color={colors.mutedForeground} />}
              title="Face camera is off"
              description={`Face-camera alerts work when the boarding mode is Face ID or All methods. Now: ${settings.data?.modeLabel ?? "Not set"}.`}
            />
          </Card>
        ) : (
          <DoorTab />
        )
      ) : null}
    </Screen>
  );
}

type StatusFilter = "ALL" | "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED";
type SeverityFilter = "ALL" | "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

function DoorTab() {
  const { colors } = useTheme();
  const incidents = useIncidents();
  const scans = useFaceScans();
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [severity, setSeverity] = useState<SeverityFilter>("ALL");
  const [search, setSearch] = useState("");
  const list = incidents.data ?? [];
  const filtered = useMemo(
    () =>
      list.filter((i) => {
        if (status !== "ALL" && i.status !== status) return false;
        if (severity !== "ALL" && i.severity !== severity) return false;
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return String(i.busNumber || i.busId).toLowerCase().includes(q) || (i.stopName || "").toLowerCase().includes(q) || i.incidentType.toLowerCase().includes(q);
      }),
    [list, status, severity, search]
  );
  return (
    <>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Camera size={20} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <WithInfo
              label="Recent face-camera check-ins"
              info={{ text: "Students are boarded by the camera when the bus slows below 10 km/h, or when they tap “I'm in front of the camera”." }}
            >
              <SectionTitle>Recent face-camera check-ins</SectionTitle>
            </WithInfo>
          </View>
        </View>
        {scans.isLoading ? <Skeleton lines={2} height={56} /> : null}
        {scans.isError ? <Alert tone="danger">{scans.error.message}</Alert> : null}
        {scans.data && scans.data.length === 0 ? <Muted>No bus-camera face check-ins recorded yet.</Muted> : null}
        {(scans.data ?? []).map((s) => (
          <FaceScanRow key={s.id} scan={s} />
        ))}
      </Card>

      <ChipTabs<StatusFilter>
        label="Incident status"
        value={status}
        onChange={setStatus}
        options={[
          { value: "ALL", label: "All" },
          { value: "ACTIVE", label: "Open" },
          { value: "ACKNOWLEDGED", label: "Acknowledged" },
          { value: "RESOLVED", label: "Resolved" },
        ]}
      />
      <PickerField<SeverityFilter>
        label="Severity"
        value={severity}
        onChange={setSeverity}
        options={[
          { value: "ALL", label: "All severities" },
          { value: "CRITICAL", label: "Critical" },
          { value: "HIGH", label: "High" },
          { value: "MEDIUM", label: "Medium" },
          { value: "LOW", label: "Low" },
        ]}
      />
      <Field label="Search incidents">
        <Input value={search} onChangeText={setSearch} placeholder="Bus, stop or type" autoCorrect={false} autoCapitalize="none" />
      </Field>
      {incidents.isError && !incidents.data ? <Alert tone="danger" title="Could not load incidents">{incidents.error.message}</Alert> : null}
      {incidents.isLoading ? <Skeleton lines={3} height={150} /> : null}
      {incidents.data && filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ShieldCheck size={22} color={colors.mutedForeground} />}
            title={list.length === 0 ? "No security incidents" : "No incidents match"}
            description={list.length === 0 ? "Face cameras have not flagged anyone. New alerts appear here straight away." : "Change the filters or search to see other incidents."}
            action={
              status !== "ALL" || severity !== "ALL" || search ? (
                <Button variant="secondary" label="Clear filters" onPress={() => { setStatus("ALL"); setSeverity("ALL"); setSearch(""); }} />
              ) : undefined
            }
          />
        </Card>
      ) : null}
      {filtered.map((i) => (
        <IncidentCard key={i.id} incident={i} />
      ))}
    </>
  );
}

function FaceScanRow({ scan: s }: { scan: FaceScan }) {
  const { colors } = useTheme();
  const [photo, setPhoto] = useState(false);
  const hasGps = s.latitude != null && s.longitude != null && (s.latitude !== 0 || s.longitude !== 0);
  return (
    <View style={{ gap: 6, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border }}>
      <Body strong>{`${s.studentName}${s.busNumber != null ? ` · Bus ${s.busNumber}` : ""}${s.registrationNo ? ` (${s.registrationNo})` : ""}${s.channel ? ` · ${s.channel}` : ""}`}</Body>
      <BadgeRow>
        <Badge tone={s.autoDetected ? "blue" : "green"}>{s.autoDetected ? "Auto-boarded" : "Verified"}</Badge>
        <Muted>{`${dateTimeIst(s.timestamp)} IST`}</Muted>
      </BadgeRow>
      {s.hasEvidence ? (
        photo ? (
          <AuthImage uri={`/api/transport-manager/face-scans/${encodeURIComponent(s.id)}/evidence`} alt={`Face camera check-in photo for ${s.studentName}`} size={140} />
        ) : (
          <Button variant="ghost" label="View face-camera photo (access is logged)" icon={<Eye size={16} color={colors.primary} />} onPress={() => setPhoto(true)} style={{ alignSelf: "flex-start", paddingHorizontal: 0 }} />
        )
      ) : null}
      {hasGps ? (
        <Button
          variant="ghost"
          label={`GPS ${s.latitude!.toFixed(4)}, ${s.longitude!.toFixed(4)} · View map`}
          onPress={() => void Linking.openURL(`https://www.google.com/maps?q=${s.latitude},${s.longitude}`)}
          style={{ alignSelf: "flex-start", paddingHorizontal: 0 }}
        />
      ) : null}
    </View>
  );
}
