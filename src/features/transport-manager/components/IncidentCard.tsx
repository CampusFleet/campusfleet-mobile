/**
 * One face-camera security incident (web SecurityIncidentCard): severity, bus, stop, sightings, evidence photos
 * (opened on request; each view is audited by the server) and the manager's actions. Resolving opens a sheet
 * with notes and "False alert" (used for the Face ID accuracy metrics).
 */
import { useState } from "react";
import { Alert as NativeAlert, Linking, ScrollView, View } from "react-native";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { BusFront, CheckCircle2, Clock, Eye, MapPin, Send } from "lucide-react-native";
import { Alert, Badge, Button, Card, Field, Input } from "@/components/ui";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useAlertDriver, useUpdateIncident } from "../api";
import { INCIDENT_STATUS_LABEL, SEVERITY_LABEL, dateTimeIst, incidentStatusTone, sentence, timeIst } from "../format";
import type { Incident } from "../schemas";
import { AuthImage, BadgeRow, Body, CheckRow, Muted, Sheet } from "./kit";

export function IncidentCard({ incident, showBusLink = true, resolveNote }: { incident: Incident; showBusLink?: boolean; resolveNote?: string }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const update = useUpdateIncident();
  const alertDriver = useAlertDriver();
  const [showPhotos, setShowPhotos] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [notes, setNotes] = useState("");
  const [falseAlert, setFalseAlert] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const critical = incident.severity === "CRITICAL";
  const sightings = incident.sightings;
  const photos = (sightings.length ? sightings : [{ id: "", door: null, capturedAt: incident.createdAt, hasEvidence: Boolean(incident.hasEvidence) }])
    .filter((x) => x.hasEvidence)
    .slice(0, 8);
  const meta = (incident.metadata ?? {}) as Record<string, unknown>;
  const hasGps = incident.latitude !== 0 || incident.longitude !== 0;

  const acknowledge = () =>
    update.mutate(
      { id: incident.id, status: "ACKNOWLEDGED" },
      {
        onSuccess: () => setMsg({ ok: true, text: "Incident acknowledged." }),
        onError: (e) => setMsg({ ok: false, text: e.message }),
      }
    );

  const resolve = () =>
    update.mutate(
      { id: incident.id, status: "RESOLVED", resolutionNotes: notes.trim() || resolveNote || "Resolved by Transport Manager", falseAlert },
      {
        onSuccess: () => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setResolving(false);
          setNotes("");
          setFalseAlert(false);
          setMsg({ ok: true, text: "Incident resolved." });
        },
        onError: (e) => NativeAlert.alert("Could not resolve", e.message),
      }
    );

  const sendDriverAlert = () =>
    NativeAlert.alert("Alert the driver?", `Sends a warning to the driver of Bus ${incident.busNumber ?? incident.busId} today.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Send alert",
        onPress: () =>
          alertDriver.mutate(incident.id, {
            onSuccess: (d) => setMsg({ ok: d.sent > 0, text: d.message }),
            onError: (e) => setMsg({ ok: false, text: e.message }),
          }),
      },
    ]);

  return (
    <Card style={critical && incident.status === "ACTIVE" ? { borderColor: colors.dangerBorder } : undefined}>
      <BadgeRow>
        <Badge tone={critical ? "red" : "amber"}>{SEVERITY_LABEL[incident.severity] ?? sentence(incident.severity)}</Badge>
        <Badge>{sentence(incident.incidentType)}</Badge>
        {meta.source === "BUS_FACE_SCAN" ? <Badge tone="blue">{`Face camera scan${meta.channel ? ` · ${String(meta.channel)}` : ""}`}</Badge> : null}
        {meta.source === "PASSIVE_BUS_SCAN" ? (
          <Badge tone="blue">{`Auto low-speed scan${meta.speed_kmh != null ? ` · ${Math.round(Number(meta.speed_kmh))} km/h` : ""}`}</Badge>
        ) : null}
        <Badge tone={incidentStatusTone(incident.status)} dot>
          {INCIDENT_STATUS_LABEL[incident.status] ?? sentence(incident.status)}
        </Badge>
      </BadgeRow>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <BusFront size={16} color={colors.mutedForeground} />
        <Body strong>{`Bus ${incident.busNumber ?? incident.busId}`}</Body>
        {incident.busRegistrationNo ? <Muted>{`(${incident.busRegistrationNo})`}</Muted> : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <MapPin size={16} color={colors.mutedForeground} />
        <Body>{incident.stopName || "Stop not known"}</Body>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Clock size={16} color={colors.mutedForeground} />
        <Muted>{dateTimeIst(incident.createdAt)}</Muted>
      </View>
      {(incident.sightingCount ?? 1) > 1 ? (
        <Badge tone="amber">{`Same person seen ${incident.sightingCount} times${incident.lastSeenAt ? ` · last at ${timeIst(incident.lastSeenAt)}` : ""}`}</Badge>
      ) : null}
      {hasGps ? (
        <Button
          variant="ghost"
          label={`GPS ${incident.latitude.toFixed(4)}, ${incident.longitude.toFixed(4)} · View map`}
          icon={<MapPin size={16} color={colors.primary} />}
          onPress={() => void Linking.openURL(`https://www.google.com/maps?q=${incident.latitude},${incident.longitude}`)}
          style={{ alignSelf: "flex-start", paddingHorizontal: 0 }}
        />
      ) : null}
      {photos.length > 0 ? (
        showPhotos ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {photos.map((x) => (
              <View key={x.id || "main"} style={{ gap: 4, width: 112 }}>
                <AuthImage uri={`/api/biometrics/evidence/${encodeURIComponent(incident.id)}${x.id ? `?sighting=${encodeURIComponent(x.id)}` : ""}`} alt="Face camera evidence" size={112} />
                <Muted numberOfLines={1}>
                  {`${timeIst(x.capturedAt)}${x.door ? ` · ${x.door === "CABIN" ? "cabin" : x.door === "IN" ? "boarding" : "leaving"}` : ""}`}
                </Muted>
              </View>
            ))}
          </ScrollView>
        ) : (
          <Button
            variant="secondary"
            label={`View face-camera photo${photos.length > 1 ? "s" : ""} (access is logged)`}
            icon={<Eye size={16} color={colors.primary} />}
            onPress={() => setShowPhotos(true)}
          />
        )
      ) : null}
      {incident.resolutionNotes ? <Muted>{`Resolution notes: ${incident.resolutionNotes}`}</Muted> : null}
      {msg ? <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button variant="secondary" label="Alert driver" icon={<Send size={16} color={colors.primary} />} loading={alertDriver.isPending} onPress={sendDriverAlert} />
        {incident.status === "ACTIVE" ? (
          <Button variant="secondary" label="Acknowledge" icon={<Clock size={16} color={colors.primary} />} loading={update.isPending && !resolving} onPress={acknowledge} />
        ) : null}
        {incident.status !== "RESOLVED" ? (
          <Button variant="success" label="Resolve" icon={<CheckCircle2 size={16} color="#ffffff" />} onPress={() => setResolving(true)} />
        ) : null}
        {showBusLink ? <Button variant="ghost" label="Open bus" onPress={() => router.push(to(`buses/${incident.busId}`, { tab: "alerts" }))} /> : null}
      </View>
      <Sheet
        open={resolving}
        onClose={() => setResolving(false)}
        title="Resolve incident"
        footer={<Button variant="success" size="lg" label="Resolve and close" loading={update.isPending} onPress={resolve} />}
      >
        <Body>{`Bus ${incident.busNumber ?? incident.busId} at ${incident.stopName || "a stop not on record"}.`}</Body>
        <Field label="What happened" hint="For example: driver checked the student's ID card; guest faculty; person asked to leave.">
          <Input value={notes} onChangeText={setNotes} multiline style={{ minHeight: 96, textAlignVertical: "top" }} maxLength={500} />
        </Field>
        <CheckRow checked={falseAlert} onChange={setFalseAlert} label="False alert" hint="This was an enrolled rider the camera did not recognise. Used for the accuracy metrics." />
      </Sheet>
    </Card>
  );
}
