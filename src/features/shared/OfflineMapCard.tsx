/**
 * "Offline map" in Account (every role) and the one-tap prompt on the driver / conductor Duty screen.
 * Download, progress, size and delete of the campus map pack (src/lib/offline-map.ts).
 */
import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Map as MapIcon } from "lucide-react-native";
import { Alert, Button, Card } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import {
  deleteCampusMap,
  downloadCampusMap,
  formatMegabytes,
  resumeCampusMap,
  useOfflineMap,
  type OfflineMapState,
} from "@/lib/offline-map";
import { useTheme } from "@/lib/theme-context";
import { useCampusMapArea } from "./offline-map-area";
import { CardHeader } from "./ui";

export const OFFLINE_MAP_TITLE = "Offline map";
export const OFFLINE_MAP_SUBTITLE = "Download the map of your campus area so it works without internet";

function savedOn(iso: string): string {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
}

function Progress({ percent }: { percent: number }) {
  const { colors } = useTheme();
  const p = Math.max(0, Math.min(100, percent));
  return (
    <View
      style={[styles.track, { backgroundColor: colors.subtle }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: p }}
    >
      <View style={[styles.fill, { width: `${p}%`, backgroundColor: colors.primary }]} />
    </View>
  );
}

export function OfflineMapCard() {
  const { colors } = useTheme();
  const map = useOfflineMap();
  const area = useCampusMapArea(map.phase === "none" || map.phase === "error" || map.phase === "ready");
  const [busy, setBusy] = useState(false);
  const plan = area.data?.plan ?? null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  const download = () => {
    if (area.data) void run(() => downloadCampusMap(area.data!.area));
  };

  let body: ReactNode;
  if (map.phase === "unsupported") {
    body = <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Offline maps work in the phone app.</Text>;
  } else if (map.phase === "loading") {
    body = <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Checking for a saved map…</Text>;
  } else if (map.phase === "downloading") {
    body = (
      <>
        <Text style={[TYPE.body, { color: colors.foreground }]}>
          Downloading {map.percent}% ({formatMegabytes(map.bytes)})
        </Text>
        <Progress percent={map.percent} />
        <Button variant="secondary" label="Cancel and delete" onPress={() => void run(deleteCampusMap)} />
      </>
    );
  } else if (map.phase === "incomplete") {
    body = (
      <>
        <Text style={[TYPE.body, { color: colors.foreground }]}>Download stopped at {map.percent}%.</Text>
        <Progress percent={map.percent} />
        <View style={styles.actions}>
          <Button label="Continue download" loading={busy} onPress={() => void run(resumeCampusMap)} />
          <Button variant="danger" label="Delete" disabled={busy} onPress={() => void run(deleteCampusMap)} />
        </View>
      </>
    );
  } else if (map.phase === "ready") {
    body = (
      <>
        <Text style={[TYPE.body, { color: colors.foreground }]}>
          Saved: {map.campusName}, {formatMegabytes(map.bytes)}
          {savedOn(map.downloadedAt) ? `, ${savedOn(map.downloadedAt)}` : ""}
        </Text>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Maps use it when there is no internet. It updates every month on Wi-Fi.</Text>
        <View style={styles.actions}>
          {area.data?.plan ? <Button variant="secondary" label="Update now" loading={busy} onPress={download} /> : null}
          <Button variant="danger" label="Delete" disabled={busy} onPress={() => void run(deleteCampusMap)} />
        </View>
      </>
    );
  } else {
    // none or error
    body = (
      <>
        {map.phase === "error" ? <Alert tone="danger">{map.message}</Alert> : null}
        {area.isPending ? (
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Finding your campus area…</Text>
        ) : area.isError ? (
          <Alert tone="warning">{area.error.message}</Alert>
        ) : !area.data ? (
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Your account is not linked to a campus with a map position yet.</Text>
        ) : !plan ? (
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>The area around your campus is too large to download as one map.</Text>
        ) : (
          <>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
              {area.data.area.campusName} and its stops, about {formatMegabytes(plan.estimatedBytes)} at most. Best on Wi-Fi.
            </Text>
            <Button label={map.phase === "error" ? "Try again" : "Download map"} loading={busy} onPress={download} />
          </>
        )}
      </>
    );
  }

  return (
    <Card>
      <CardHeader icon={<MapIcon size={20} color={colors.primary} />} title={OFFLINE_MAP_TITLE} subtitle={OFFLINE_MAP_SUBTITLE} />
      {body}
    </Card>
  );
}

/** Driver / conductor Duty: shown while the campus map is not saved; one tap downloads it. */
export function OfflineMapPrompt() {
  const { colors } = useTheme();
  const map = useOfflineMap();
  const [hidden, setHidden] = useState(false);
  const area = useCampusMapArea(map.phase === "none");
  if (hidden || !showPrompt(map)) return null;
  if (map.phase === "downloading") {
    return (
      <Card>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Saving the campus map… {map.percent}%</Text>
        <Progress percent={map.percent} />
      </Card>
    );
  }
  const plan = area.data?.plan;
  if (!area.data || !plan) return null;
  return (
    <Card>
      <CardHeader
        icon={<MapIcon size={20} color={colors.primary} />}
        title="Save the campus map"
        subtitle={`The map keeps working where there is no signal. About ${formatMegabytes(plan.estimatedBytes)} at most.`}
      />
      <View style={styles.actions}>
        <Button label="Download map" onPress={() => void downloadCampusMap(area.data!.area)} />
        <Button variant="ghost" label="Not now" onPress={() => setHidden(true)} />
      </View>
    </Card>
  );
}

export function showPrompt(map: OfflineMapState): boolean {
  return map.phase === "none" || map.phase === "downloading";
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  track: { height: 8, borderRadius: RADII.pill, overflow: "hidden" },
  fill: { height: 8 },
});
