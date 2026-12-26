/**
 * "Check display" (developer Devices → display-check): scan the door screen with the camera (iOS and Android), or on
 * Android read the display's code over USB (checkDisplayOverUsb). Both POST /api/developer/devices/bus-displays/check:
 * the server checks the code and stores the display's clock offset; nothing marks attendance. Website: DisplayCheckSheet.
 */
import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { ScanLine, Usb } from "lucide-react-native";
import { Alert, Button, Card } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { checkDisplayOverUsb } from "@/core/bus-display/setup-flow";
import { usbChipName } from "@/core/bus-display/serial";
import { useTheme } from "@/lib/theme-context";
import { kitStyles } from "@/features/engineer/components/kit";
import { usbSerialAvailable } from "../../../../modules/cf-usb-serial";
import { createSetupApi, useCheckDisplayCode, useRefreshDevices } from "../api";
import { BoardLog, useBoardLog } from "./BoardLog";
import { BoardChooser, useBoardConnection } from "./BoardConnect";
import { CHECKING_TEXT, busLabel, checkOutcome, setupFailureText, type CheckOutcome } from "./logic";
import { ScreenScanner } from "./ScreenScanner";
import type { UsbSerialPortLike } from "./usb-port";

export interface CheckTarget {
  busId: number;
  busNumber: number;
}

/** "Display works · clock 0.4 s off" (+ "This code is from Bus 37's display."), or the server's message. */
export function OutcomeAlert({ outcome }: { outcome: CheckOutcome }) {
  const tone = outcome.ok ? "success" : "danger";
  return outcome.note ? (
    <Alert tone={tone} title={outcome.text}>
      {outcome.note}
    </Alert>
  ) : (
    <Alert tone={tone}>{outcome.text}</Alert>
  );
}

/** The check for one bus: camera scan, and USB on Android. The device list reloads after a check reaches the server. */
export function DisplayCheckPanel({ target }: { target: CheckTarget }) {
  const { colors } = useTheme();
  const usb = usbSerialAvailable();
  const api = useMemo(() => createSetupApi(), []);
  const scan = useCheckDisplayCode();
  const refresh = useRefreshDevices();
  const log = useBoardLog();
  const [mode, setMode] = useState<"usb" | "camera" | null>(null);
  const [scanning, setScanning] = useState(false);
  const [usbBusy, setUsbBusy] = useState(false);
  const [outcome, setOutcome] = useState<CheckOutcome | null>(null);
  const bus = busLabel(target.busNumber);

  const runUsbCheck = async (port: UsbSerialPortLike) => {
    setUsbBusy(true);
    const info = port.getInfo();
    log.add(`USB: ${usbChipName(info.usbVendorId, info.usbProductId)}`);
    try {
      const r = await checkDisplayOverUsb({ port, api, onLog: log.add });
      setOutcome(checkOutcome(r, target.busNumber));
      void refresh();
    } catch (e) {
      setOutcome({ ok: false, text: setupFailureText(e) });
    } finally {
      await port.close().catch(() => {});
      setUsbBusy(false);
    }
  };
  const connection = useBoardConnection((port) => void runUsbCheck(port));
  const busy = usbBusy || connection.busy || scan.isPending;

  const checkOverUsb = () => {
    if (busy) return;
    setMode("usb");
    setScanning(false);
    setOutcome(null);
    void connection.connect();
  };
  const scanScreen = () => {
    if (busy) return;
    setMode("camera");
    connection.reset();
    setOutcome(null);
    setScanning(true);
  };
  const onCode = (code: string) => {
    setScanning(false);
    scan.mutate(code, {
      onSuccess: (r) => setOutcome(checkOutcome(r, target.busNumber)),
      onError: (e) => setOutcome({ ok: false, text: e.message || "Could not check the display." }),
    });
  };

  return (
    <Card>
      <Text style={[TYPE.sectionTitle, { color: colors.foreground }]} accessibilityRole="header">
        {`Check ${bus}'s door display`}
      </Text>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
        {usb ? "Read the display's code over USB, or scan its screen with this phone's camera." : "Scan the display's screen with this phone's camera."}
      </Text>
      <View style={kitStyles.wrap}>
        <Button
          style={{ flexGrow: 1 }}
          variant="secondary"
          label="Scan the screen"
          accessibilityLabel={`Scan the screen, ${bus}`}
          icon={<ScanLine size={16} color={colors.foreground} />}
          disabled={busy || scanning}
          loading={scan.isPending}
          onPress={scanScreen}
        />
        {usb ? (
          <Button
            style={{ flexGrow: 1 }}
            variant="secondary"
            label="Check over USB"
            accessibilityLabel={`Check over USB, ${bus}`}
            icon={<Usb size={16} color={colors.foreground} />}
            disabled={busy}
            loading={usbBusy || connection.busy}
            onPress={checkOverUsb}
          />
        ) : null}
      </View>
      {mode === "usb" && connection.choices ? <BoardChooser choices={connection.choices} busy={busy} onChoose={(d) => void connection.choose(d)} /> : null}
      {mode === "usb" && connection.message ? (
        <Text accessibilityRole="alert" style={[TYPE.body, { color: colors.mutedForeground }]}>
          {connection.message}
        </Text>
      ) : null}
      {scanning ? <ScreenScanner onCode={onCode} onNotDisplayCode={(text) => setOutcome({ ok: false, text })} /> : null}
      {busy && !connection.busy ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{CHECKING_TEXT}</Text> : null}
      {outcome ? <OutcomeAlert outcome={outcome} /> : null}
      {mode === "usb" && (usbBusy || outcome) ? (
        <View style={{ gap: SPACING.sm }}>
          <BoardLog lines={log.lines} />
        </View>
      ) : null}
    </Card>
  );
}
