/**
 * /developer/bus-display-setup?busId=&campusId=: door display setup for one bus over USB OTG (Android, cf-usb-serial).
 * Developers only (platform docs/DEVICE_SETUP_SPLIT.md); calls /api/developer/devices/bus-displays/*.
 * 1 Wire the board (WiringGuide), 2 Connect (list → choose → permission), 3 Install and send the key
 * (runDisplaySetup: firmware when needed with esptool-js, sealed key, proof, code check), 4 Check the screen (camera).
 * The bus key travels sealed from the server to the board; this app never sees it. iPhones (no USB serial) get a
 * message and the wiring guide. Website: DisplaySetupSheet (same steps and words).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert as RNAlert, Platform, StyleSheet, Text, View } from "react-native";
import { router, usePreventRemove } from "expo-router";
import { requireOptionalNativeModule } from "expo";
import { BusFront, CheckCircle2, ScanLine } from "lucide-react-native";
import { Alert, Button, Card, EmptyState, QueryState, Screen, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import type { FirmwareRelease, WiringVideo } from "@/core/bus-display/api-types";
import { NOT_CONFIGURED_TEXT } from "@/core/bus-display/api-types";
import { usbChipName } from "@/core/bus-display/serial";
import { runDisplaySetup, type SetupResult, type SetupStep } from "@/core/bus-display/setup-flow";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { usbSerialAvailable } from "../../../modules/cf-usb-serial";
import { createSetupApi, useCheckDisplayCode, useDevices, useRefreshDevices } from "./api";
import { BoardLog, useBoardLog } from "./bus-display/BoardLog";
import { BoardConnectPanel, useBoardConnection } from "./bus-display/BoardConnect";
import { OutcomeAlert } from "./bus-display/DisplayCheck";
import {
  CHECKING_TEXT,
  CONNECT_TEXT,
  IPHONE_TEXT,
  KEEP_PLUGGED_TEXT,
  NO_USB_MODULE_TEXT,
  REPLACED_TEXT,
  WAIT_FOR_SETUP_TEXT,
  WIZARD_STEPS,
  busLabel,
  checkOutcome,
  checkScreenText,
  readyText,
  setupDoneTitle,
  setupFailureText,
  stepText,
  usbCheckedText,
  type CheckOutcome,
} from "./bus-display/logic";
import { ScreenScanner } from "./bus-display/ScreenScanner";
import type { UsbSerialPortLike } from "./bus-display/usb-port";
import type { DeviceBusRow } from "./schemas";
import { WiringGuide } from "./bus-display/WiringGuide";

type WizardStep = 1 | 2 | 3 | 4;
type Run =
  | { state: "idle" }
  | { state: "running"; step: SetupStep; percent: number | null }
  | { state: "failed"; message: string }
  | { state: "done"; result: SetupResult };

const KEEP_AWAKE_TAG = "cf-bus-display-setup";
type KeepAwake = typeof import("expo-keep-awake");
/** expo-keep-awake (installed with expo), or null when this build has no native module for it. */
function loadKeepAwake(): KeepAwake | null {
  try {
    if (!requireOptionalNativeModule("ExpoKeepAwake")) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-keep-awake") as KeepAwake;
  } catch {
    return null;
  }
}

export function BusDisplaySetupScreen({ busId, campusId = null }: { busId: number; campusId?: string | null }) {
  const query = useDevices(campusId);
  const validBus = Number.isInteger(busId) && busId > 0;
  return (
    <Screen>
      <QueryState query={query} skeleton={<Skeleton lines={3} height={140} />}>
        {(data) => {
          const row = validBus ? data.buses.find((b) => b.busId === busId) : undefined;
          if (!row) return <NotOnCampus />;
          if (!data.ready.displays) return <Alert tone="warning" title="Not ready yet">{NOT_CONFIGURED_TEXT}</Alert>;
          if (!usbSerialAvailable()) return <NoUsb video={data.displayVideo} />;
          return <SetupWizard row={row} firmware={data.displayFirmware} video={data.displayVideo} />;
        }}
      </QueryState>
    </Screen>
  );
}

function NotOnCampus() {
  const { colors } = useTheme();
  const to = usePortalHref();
  return (
    <Card>
      <EmptyState
        icon={<BusFront size={22} color={colors.mutedForeground} />}
        title="This bus is not in the list"
        description="Open the setup from Devices."
        action={<Button variant="secondary" label="Devices" onPress={() => router.replace(to("devices"))} />}
      />
    </Card>
  );
}

/** iPhones and app builds without the USB module: the reason, and the wiring guide to read. */
function NoUsb({ video }: { video: WiringVideo | null }) {
  return (
    <>
      <Alert tone="warning">{Platform.OS === "ios" ? IPHONE_TEXT : NO_USB_MODULE_TEXT}</Alert>
      <WiringGuide video={video} />
    </>
  );
}

function SetupWizard({ row, firmware, video }: { row: DeviceBusRow; firmware: FirmwareRelease | null; video: WiringVideo | null }) {
  const to = usePortalHref();
  const api = useMemo(() => createSetupApi(), []);
  const refresh = useRefreshDevices();
  const { lines: logLines, add: addLog } = useBoardLog();
  const [step, setStep] = useState<WizardStep>(1);
  const [port, setPort] = useState<UsbSerialPortLike | null>(null);
  const [run, setRun] = useState<Run>({ state: "idle" });
  const runningRef = useRef(false);
  const running = run.state === "running";
  const bus = busLabel(run.state === "done" ? run.result.busNumber : row.busNumber);

  // Leaving now would cut the board off half way through.
  usePreventRemove(running, () => RNAlert.alert(WAIT_FOR_SETUP_TEXT));

  const start = useCallback(
    async (p: UsbSerialPortLike, reinstall: boolean) => {
      if (runningRef.current) return;
      runningRef.current = true;
      setRun({ state: "running", step: "connect", percent: null });
      // After a failed try the port may still be open.
      await p.close().catch(() => {});
      const info = p.getInfo();
      addLog(`USB: ${usbChipName(info.usbVendorId, info.usbProductId)}${reinstall ? " · reinstalling the firmware" : ""}`);
      const keepAwake = loadKeepAwake();
      await keepAwake?.activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
      try {
        const result = await runDisplaySetup({
          port: p,
          busId: row.busId,
          firmware,
          api,
          reinstall,
          onStep: (s) => setRun((r) => (r.state === "running" ? { state: "running", step: s, percent: s === "firmware" ? 0 : null } : r)),
          onProgress: (percent) => setRun((r) => (r.state === "running" ? { ...r, percent } : r)),
          onLog: addLog,
        });
        setRun({ state: "done", result });
      } catch (e) {
        setRun({ state: "failed", message: setupFailureText(e) });
      } finally {
        runningRef.current = false;
        await keepAwake?.deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
        void refresh();
      }
    },
    [addLog, api, firmware, refresh, row.busId]
  );

  const connection = useBoardConnection((p) => {
    setPort(p);
    setStep(3);
    void start(p, false);
  });

  // The setup must not outlive the screen's port.
  useEffect(() => () => void port?.close().catch(() => {}), [port]);

  const done = () => {
    if (router.canGoBack()) router.back();
    else router.replace(to("devices"));
  };

  return (
    <>
      <StepHeader step={step} />
      {step === 1 ? (
        <>
          <WiringGuide video={video} />
          <Button size="lg" label="Next" onPress={() => setStep(2)} />
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Card>
            <BoardConnectPanel connection={connection} text={CONNECT_TEXT} />
          </Card>
          <Button variant="secondary" label="Back" onPress={() => setStep(1)} />
        </>
      ) : null}

      {step === 3 ? (
        <>
          <Card>
            {run.state === "running" ? <RunningStatus step={run.step} percent={run.percent} /> : null}
            {run.state === "failed" ? <Alert tone="danger">{run.message}</Alert> : null}
            {run.state === "done" ? (
              run.result.replacedOldDisplay ? (
                <Alert tone="success" title={setupDoneTitle(run.result.busNumber)}>
                  {REPLACED_TEXT}
                </Alert>
              ) : (
                <Alert tone="success">{setupDoneTitle(run.result.busNumber)}</Alert>
              )
            ) : null}
            <BoardLog lines={logLines} />
          </Card>
          {run.state === "failed" ? (
            <View style={{ gap: SPACING.sm }}>
              {port ? <Button size="lg" label="Try again" onPress={() => void start(port, false)} /> : null}
              {port && firmware ? <Button variant="secondary" label="Reinstall the firmware" onPress={() => void start(port, true)} /> : null}
              <Button
                variant="secondary"
                label="Back"
                onPress={() => {
                  connection.reset();
                  setStep(2);
                }}
              />
            </View>
          ) : null}
          {run.state === "done" ? <Button size="lg" label="Next" onPress={() => setStep(4)} /> : null}
        </>
      ) : null}

      {step === 4 ? (
        <>
          <ScreenCheck busNumber={row.busNumber} usbOffsetMs={run.state === "done" ? run.result.clockOffsetMs : null} />
          <Alert tone="success">{readyText(run.state === "done" ? run.result.busNumber : row.busNumber)}</Alert>
          <Button size="lg" label="Done" accessibilityLabel={`Done, ${bus}`} onPress={done} />
        </>
      ) : null}
    </>
  );
}

/** "Step 2 of 4" + the step's name, with four bars (done and current filled). */
function StepHeader({ step }: { step: WizardStep }) {
  const { colors } = useTheme();
  const title = WIZARD_STEPS[step - 1];
  return (
    <View style={{ gap: SPACING.sm }} accessible accessibilityRole="header" accessibilityLabel={`Step ${step} of ${WIZARD_STEPS.length}: ${title}`}>
      <View style={styles.bars}>
        {WIZARD_STEPS.map((label, i) => (
          <View key={label} style={[styles.bar, { backgroundColor: i < step ? colors.primary : colors.border }]} />
        ))}
      </View>
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
        Step {step} of {WIZARD_STEPS.length}
      </Text>
      <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>{title}</Text>
    </View>
  );
}

/** "Installing the firmware… 43%" with a progress bar while the firmware goes on. */
function RunningStatus({ step, percent }: { step: SetupStep; percent: number | null }) {
  const { colors } = useTheme();
  const showBar = step === "firmware" && percent !== null;
  const value = Math.max(0, Math.min(100, Math.round(percent ?? 0)));
  return (
    <View style={{ gap: SPACING.sm }}>
      <Text accessibilityLiveRegion="polite" style={[TYPE.bodyStrong, { color: colors.foreground }]}>
        {stepText(step, percent)}
      </Text>
      {showBar ? (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Installing the firmware"
          accessibilityValue={{ min: 0, max: 100, now: value }}
          style={[styles.track, { backgroundColor: colors.subtle }]}
        >
          <View style={[styles.fill, { width: `${value}%`, backgroundColor: colors.primary }]} />
        </View>
      ) : null}
      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{KEEP_PLUGGED_TEXT}</Text>
    </View>
  );
}

/** Step 4: what the screen should show, the setup's USB check, and a camera scan of the screen. */
function ScreenCheck({ busNumber, usbOffsetMs }: { busNumber: number; usbOffsetMs: number | null }) {
  const { colors } = useTheme();
  const scan = useCheckDisplayCode();
  const [scanning, setScanning] = useState(false);
  const [outcome, setOutcome] = useState<CheckOutcome | null>(null);
  const onCode = (code: string) => {
    setScanning(false);
    scan.mutate(code, {
      onSuccess: (r) => setOutcome(checkOutcome(r, busNumber)),
      onError: (e) => setOutcome({ ok: false, text: e.message || "Could not check the display." }),
    });
  };
  return (
    <Card>
      <Text style={[TYPE.body, { color: colors.foreground }]}>{checkScreenText(busNumber)}</Text>
      {usbOffsetMs !== null ? (
        <View style={styles.row}>
          <CheckCircle2 size={18} color={colors.success} />
          <Text style={[TYPE.body, { color: colors.foreground, flex: 1 }]}>{usbCheckedText(usbOffsetMs)}</Text>
        </View>
      ) : null}
      {scanning ? (
        <ScreenScanner onCode={onCode} onNotDisplayCode={(text) => setOutcome({ ok: false, text })} />
      ) : (
        <Button
          variant="secondary"
          label="Scan the screen"
          icon={<ScanLine size={16} color={colors.foreground} />}
          loading={scan.isPending}
          onPress={() => {
            setOutcome(null);
            setScanning(true);
          }}
        />
      )}
      {scan.isPending ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{CHECKING_TEXT}</Text> : null}
      {outcome ? <OutcomeAlert outcome={outcome} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: "row", gap: 6 },
  bar: { flex: 1, height: 6, borderRadius: RADII.pill },
  track: { height: 8, borderRadius: RADII.pill, overflow: "hidden" },
  fill: { height: 8, borderRadius: RADII.pill },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
});
