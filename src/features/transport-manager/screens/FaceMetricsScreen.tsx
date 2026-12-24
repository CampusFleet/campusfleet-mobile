/** /transport-manager/face-metrics (web FaceIdMetricsView): Face ID pilot accuracy, speed, device health and go / no-go. */
import { useState } from "react";
import { View } from "react-native";
import { CheckCircle2, XCircle } from "lucide-react-native";
import { Alert, Badge, Button, Card, Field, Input, QueryState, Screen, SectionTitle, Skeleton, Stat, WithInfo } from "@/components/ui";
import { useTheme } from "@/lib/theme-context";
import { useFaceMetrics } from "../api";
import { BadgeRow, Body, Muted, PickerField, StatCell, StatGrid } from "../components/kit";

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${(v * 100).toFixed(1)}%`);
const ms = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v < 1000 ? `${v} ms` : `${(v / 1000).toFixed(1)} s`);

export function FaceMetricsScreen() {
  const { colors } = useTheme();
  const [days, setDays] = useState("14");
  const [busInput, setBusInput] = useState("");
  const [busIds, setBusIds] = useState("");
  const q = useFaceMetrics(Number(days), busIds);
  const cleanBusIds = (v: string) =>
    v
      .split(",")
      .map((x) => x.trim())
      .filter((x) => /^\d+$/.test(x))
      .join(",");
  return (
    <Screen onRefresh={() => q.refetch()}>
      <WithInfo label="Face ID metrics" info={{ text: "Use these numbers for the go / no-go decision on face boarding." }}>
        <Body>Face-camera accuracy, speed and device health.</Body>
      </WithInfo>
      <PickerField
        label="Period"
        value={days}
        onChange={setDays}
        options={[1, 7, 14, 30, 90].map((d) => ({ value: String(d), label: `Last ${d} day${d > 1 ? "s" : ""}` }))}
      />
      <Field label="Pilot bus ids" hint="Comma separated, e.g. 3,7. Empty: all buses.">
        <Input value={busInput} onChangeText={setBusInput} keyboardType="numbers-and-punctuation" placeholder="All buses" autoCorrect={false} returnKeyType="done" onSubmitEditing={() => setBusIds(cleanBusIds(busInput))} />
      </Field>
      <Button variant="secondary" label="Apply" loading={q.isFetching} onPress={() => (cleanBusIds(busInput) === busIds ? void q.refetch() : setBusIds(cleanBusIds(busInput)))} />
      <QueryState query={q} skeleton={<Skeleton lines={4} height={80} />}>
        {({ metrics: m, evaluation }) => (
          <>
            <Alert tone={evaluation.go ? "success" : "warning"} title={evaluation.go ? "Go: criteria met for fleet roll-out" : "Not ready yet: see the failing criteria"}>
              {`${evaluation.checks.filter((c) => c.ok).length} of ${evaluation.checks.length} criteria passed.`}
            </Alert>
            <View style={{ gap: 6 }}>
              {evaluation.checks.map((c) => (
                <View key={c.name} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  {c.ok ? <CheckCircle2 size={16} color={colors.success} /> : <XCircle size={16} color={colors.danger} />}
                  <Body>{`${c.ok ? "Passed" : "Failed"}: ${c.name}`}</Body>
                </View>
              ))}
            </View>
            <StatGrid>
              <StatCell><Stat label={`Door crossings · ${m.decided} decided`} value={m.captures} /></StatCell>
              <StatCell><Stat label={`Match rate · ${pct(m.rosterMatchShare)} in roster`} value={pct(m.matchRate)} /></StatCell>
              <StatCell><Stat label={`Unregistered · ${m.unauthorizedIncidents} alerts`} value={pct(m.unknownRate)} /></StatCell>
              <StatCell><Stat label={`False alerts · ${pct(m.falseAlertRate)}`} value={m.falseAlertReports} /></StatCell>
              <StatCell><Stat label="Spoof attempts blocked" value={m.spoofRejected} /></StatCell>
              <StatCell><Stat label="Unusable frames" value={m.rejectedLowQuality} /></StatCell>
              <StatCell><Stat label="Decision time p50 / p95" value={`${ms(m.latencyP50Ms)} / ${ms(m.latencyP95Ms)}`} /></StatCell>
              <StatCell><Stat label="From offline buffer" value={pct(m.offlineUploadShare)} /></StatCell>
              <StatCell><Stat label={`Devices online · ${m.devices.staleQueues} stale queues`} value={`${m.devices.online}/${m.devices.total}`} /></StatCell>
              <StatCell><Stat label="Unprocessed captures" value={m.failedPending} /></StatCell>
              <StatCell>
                <Stat
                  label={m.threshold?.calibratedAt ? `Threshold · FNMR ${pct(m.threshold.fnmr)}` : "Threshold · provisional"}
                  value={m.threshold ? m.threshold.threshold : "—"}
                />
              </StatCell>
            </StatGrid>
            <Muted>Unusable frames: blurred, too small or side-on. Stale queues: uploads older than 1 hour.</Muted>
            <Card>
              <SectionTitle>Outcomes</SectionTitle>
              {Object.keys(m.outcomes).length === 0 ? (
                <Muted>No door crossings in this period yet.</Muted>
              ) : (
                <BadgeRow>
                  {Object.entries(m.outcomes)
                    .sort((a, b) => b[1] - a[1])
                    .map(([k, v]) => (
                      <Badge key={k}>{`${k.replace(/_/g, " ").toLowerCase()}: ${v}`}</Badge>
                    ))}
                </BadgeRow>
              )}
            </Card>
          </>
        )}
      </QueryState>
    </Screen>
  );
}
