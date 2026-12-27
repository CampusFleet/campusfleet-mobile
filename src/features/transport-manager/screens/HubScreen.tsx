/** /transport-manager: the hub (web TransportManagerHubView) plus the app-only shortcuts (fee payments, help). */
import { router } from "expo-router";
import { View } from "react-native";
import {
  BarChart3,
  Bell,
  BookOpen,
  Fuel,
  GitMerge,
  Navigation,
  QrCode,
  Radio,
  ReceiptIndianRupee,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Video,
} from "lucide-react-native";
import { Alert, Badge, Button, Card, ListRow, Screen, SectionTitle } from "@/components/ui";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useFleetSettings, useIncidents } from "../api";
import { Body, Muted } from "../components/kit";
import { CAMPUS_QR_HINT, CAMPUS_QR_TITLE } from "../logic";

export function HubScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const settings = useFleetSettings();
  const incidents = useIncidents();
  const faceCamera = settings.data?.faceCamera ?? true;
  const active = (incidents.data ?? []).filter((i) => i.status === "ACTIVE");
  const icon = (I: typeof QrCode) => <I size={20} color={colors.primary} />;

  return (
    <Screen onRefresh={() => Promise.all([settings.refetch(), incidents.refetch()])}>
      <View style={{ gap: 4 }}>
        <Body>Fleet, routes, seat demand and bus merging.</Body>
      </View>

      {active.length > 0 ? (
        <Alert tone="danger" title={`${active.length} open security alert${active.length > 1 ? "s" : ""}`}>
          {active
            .slice(0, 2)
            .map((i) => `Bus ${i.busNumber ?? i.busId}${i.stopName ? ` at ${i.stopName}` : ""}`)
            .join(" · ")}
        </Alert>
      ) : null}
      {active.length > 0 ? (
        <Button variant="danger" label="Open security" icon={<ShieldAlert size={18} color={colors.danger} />} onPress={() => router.push(to("security"))} />
      ) : null}

      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <ScanFace size={18} color={colors.primary} />
          <View style={{ flex: 1, gap: 2 }}>
            <Muted>Boarding mode (set by the transport engineer or admin)</Muted>
            <Body strong>{settings.data?.modeLabel ?? (settings.isError ? "Not set" : "Loading")}</Body>
          </View>
        </View>
      </Card>

      <SectionTitle>Today</SectionTitle>
      <View style={{ gap: 10 }}>
        <ListRow icon={icon(QrCode)} label="Scan a pass" hint="Scan a student's bus pass and board them on their own bus today." onPress={() => router.push(to("scan"))} />
        <ListRow icon={icon(QrCode)} label={CAMPUS_QR_TITLE} hint={CAMPUS_QR_HINT} onPress={() => router.push(to("campus-qr"))} />
        <ListRow icon={icon(Radio)} label="Live fleet" hint="Every running bus: position, speed, delay and the conductor's view." onPress={() => router.push(to("live"))} />
        <ListRow
          icon={icon(Video)}
          label="Bus monitor"
          hint="Recorder status, live cabin camera, recordings, alerts and boarding roster."
          right={<Badge tone="blue">Cameras</Badge>}
          onPress={() => router.push(to("buses"))}
        />
        {faceCamera ? (
          <ListRow
            icon={icon(ShieldAlert)}
            label="Security"
            hint="Seat checks and face-camera alerts, with proof photos and actions."
            right={<Badge tone="red">Face ID on</Badge>}
            onPress={() => router.push(to("security"))}
          />
        ) : null}
        <ListRow icon={icon(Navigation)} label="Today's trips" hint="Buses and crew for every run, add or cancel runs." onPress={() => router.push(to("trips"))} />
        <ListRow icon={icon(Fuel)} label="Fuel bills" hint="See refuels with photo and place, and add a bill for any bus." onPress={() => router.push(to("fuel"))} />
        <ListRow icon={icon(GitMerge)} label="Combine buses" hint="Merge lightly used buses at a stop, or join two routes, using today's attendance." onPress={() => router.push(to("combine-buses"))} />
      </View>

      <SectionTitle>More</SectionTitle>
      <View style={{ gap: 10 }}>
        <ListRow icon={icon(ShieldCheck)} label="Student trust" hint="Students with boarding incidents, lowest score first. Call and note what they said." onPress={() => router.push(to("student-trust"))} />
        <ListRow icon={icon(ReceiptIndianRupee)} label="Fee payments" hint="Razorpay payments that did not activate a pass: check them again." onPress={() => router.push(to("payments"))} />
        {faceCamera ? <ListRow icon={icon(BarChart3)} label="Face ID metrics" hint="Match rate, false alerts, latency and go / no-go." onPress={() => router.push(to("face-metrics"))} /> : null}
        <ListRow icon={icon(Bell)} label="Alerts" hint="Notifications sent to you." onPress={() => router.push(to("notifications"))} />
        <ListRow icon={icon(BookOpen)} label="How it works" hint="Step-by-step help for every manager task." onPress={() => router.push(to("help"))} />
      </View>
    </Screen>
  );
}
