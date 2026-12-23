/**
 * What each recorder camera of a bus does (web BusCamerasSheet): face attendance, head count, seat check,
 * picture interval, crew in view, head count tolerance. GET/PUT /api/transport-admin/buses/:id/cameras;
 * "Check recorder" asks Lagaam again (POST /api/transport-manager/buses/:id/mdvr-status).
 * Live video, "Test camera" and seat marking need the web video player and are done on the website.
 */
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, QueryState, Skeleton } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction } from "../api";
import { Chips, errorText, ToggleRow } from "./controls";
import { FormSheet } from "./FormSheet";

interface CameraFunction {
  face: boolean;
  headcount: boolean;
  seats: boolean;
  intervalS: number;
  crewAllowance: number;
}
interface Loaded {
  linked: boolean;
  online?: boolean | null;
  channels?: { id: string; name: string; state: string; recording: boolean | null }[];
  functions?: Record<string, CameraFunction>;
  headcountTolerance?: number;
  canEdit?: boolean;
}
const INTERVALS = [30, 60, 120, 300];
const DEFAULT: CameraFunction = { face: false, headcount: false, seats: false, intervalS: 60, crewAllowance: 0 };
const intervalLabel = (s: number) => (s < 60 ? `${s} s` : `${s / 60} min`);

export function BusCamerasSheet({ busId, busLabel, onClose, onSaved }: { busId: number | null; busLabel: string; onClose: () => void; onSaved: (m: string) => void }) {
  const { colors } = useTheme();
  const q = useQuery({
    queryKey: taKeys.cameras(busId ?? 0),
    enabled: busId != null,
    queryFn: () => api.get<Loaded>(`/api/transport-admin/buses/${busId}/cameras`),
  });
  const [fns, setFns] = useState<Record<string, CameraFunction>>({});
  const [tolerance, setTolerance] = useState(2);
  const [error, setError] = useState<string | null>(null);
  // Load the saved settings once per bus; a background refetch must not wipe unsaved switches.
  const [loadedFor, setLoadedFor] = useState<number | null>(null);
  useEffect(() => {
    if (q.data && busId != null && loadedFor !== busId) {
      setFns(q.data.functions || {});
      setTolerance(q.data.headcountTolerance ?? 2);
      setLoadedFor(busId);
    }
  }, [q.data, busId, loadedFor]);
  useEffect(() => {
    setError(null);
    if (busId == null) setLoadedFor(null);
  }, [busId]);
  const save = useAction(() => api.put(`/api/transport-admin/buses/${busId}/cameras`, { functions: fns, headcountTolerance: tolerance }), { invalidate: [taKeys.cameras(busId ?? 0)] });
  const check = useAction(() => api.post<{ online?: boolean }>(`/api/transport-manager/buses/${busId}/mdvr-status`), { invalidate: [taKeys.cameras(busId ?? 0)] });
  const update = (ch: string, patch: Partial<CameraFunction>) => setFns((f) => ({ ...f, [ch]: { ...DEFAULT, ...f[ch], ...patch } }));
  const canEdit = q.data?.canEdit !== false;
  return (
    <FormSheet
      open={busId != null}
      title={`${busLabel}: cameras`}
      onClose={onClose}
      primaryLabel={q.data?.linked && canEdit ? "Save cameras" : undefined}
      primaryLoading={save.isPending}
      onPrimary={() =>
        save.mutate(undefined, {
          onSuccess: () => {
            onClose();
            onSaved(`Camera settings saved for ${busLabel}.`);
          },
          onError: (e) => setError(errorText(e)),
        })
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <QueryState query={q} skeleton={<Skeleton lines={2} height={120} />}>
        {(d) =>
          !d.linked ? (
            <Alert tone="info" title="No recorder linked">
              This bus has no video recorder linked yet. Your transport engineer links recorders in Bus data sources.
            </Alert>
          ) : (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Badge tone={d.online ? "green" : "amber"} dot={Boolean(d.online)}>
                  {d.online ? "Recorder online" : d.online === false ? "Recorder offline" : "Recorder status not known"}
                </Badge>
                <View style={{ flex: 1 }} />
                <Button
                  variant="secondary"
                  label="Check recorder"
                  loading={check.isPending}
                  onPress={() =>
                    check.mutate(undefined, {
                      onSuccess: (r) => onSaved(r?.online ? "Recorder is online." : "Recorder is still offline."),
                      onError: (e) => setError(errorText(e, "Could not reach Lagaam.")),
                    })
                  }
                />
              </View>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                Cameras work only while the bus has a trip in progress and the recorder is online. Watching live video, testing a camera and marking seats are on the website.
              </Text>
              {(d.channels || []).map((c) => {
                const f = { ...DEFAULT, ...fns[c.id] };
                return (
                  <Card key={c.id}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{c.name}</Text>
                      <Badge tone={c.state === "LIVE" ? "green" : c.state === "NO_SIGNAL" ? "red" : "neutral"}>
                        {c.state === "LIVE" ? "Signal" : c.state === "NO_SIGNAL" ? "No signal" : "Not checked"}
                      </Badge>
                    </View>
                    <ToggleRow label="Face attendance" description="Match faces with students booked on the trip." value={f.face} disabled={!canEdit} onChange={(v) => update(c.id, { face: v })} />
                    <ToggleRow label="Head count" description="Count people and alert if more than boarded students." value={f.headcount} disabled={!canEdit} onChange={(v) => update(c.id, { headcount: v })} />
                    <ToggleRow label="Seat check" description="Warn when someone sits in a seat with no attendance marked. Seats are marked on the website." value={f.seats} disabled={!canEdit} onChange={(v) => update(c.id, { seats: v })} />
                    {f.face || f.headcount || f.seats ? (
                      <>
                        <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Picture every</Text>
                        <Chips label="Picture every" value={String(f.intervalS)} onChange={(v) => canEdit && update(c.id, { intervalS: Number(v) })} options={INTERVALS.map((s) => ({ value: String(s), label: intervalLabel(s) }))} />
                        {f.headcount ? (
                          <>
                            <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Crew in view (driver / conductor seen)</Text>
                            <Chips label="Crew in view" value={String(f.crewAllowance)} onChange={(v) => canEdit && update(c.id, { crewAllowance: Number(v) })} options={[0, 1, 2, 3].map((n) => ({ value: String(n), label: String(n) }))} />
                          </>
                        ) : null}
                      </>
                    ) : null}
                  </Card>
                );
              })}
              <Card>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Head count tolerance</Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Alert only when the count is higher than boarded students + crew + this number, on 3 pictures in a row.</Text>
                <Chips label="Head count tolerance" value={String(tolerance)} onChange={(v) => canEdit && setTolerance(Number(v))} options={Array.from({ length: 11 }, (_, n) => ({ value: String(n), label: String(n) }))} />
              </Card>
            </>
          )
        }
      </QueryState>
    </FormSheet>
  );
}
