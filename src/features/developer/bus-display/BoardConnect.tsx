/**
 * Finding the ESP32 on the phone's USB port: list the boards (cf-usb-serial), let the developer choose when several
 * are plugged in, ask Android for permission, then hand back the Web Serial shaped port (usb-port.ts).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Usb } from "lucide-react-native";
import { Button } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { onAttached, usbSerial, type UsbSerialDevice } from "../../../../modules/cf-usb-serial";
import { CHOOSE_BOARD_TEXT, NO_BOARD_TEXT, PERMISSION_DENIED_TEXT, boardLabel, setupFailureText } from "./logic";
import { createUsbSerialPort, type UsbSerialPortLike } from "./usb-port";

export interface BoardConnection {
  /** Looking for boards or waiting for the permission dialog. */
  busy: boolean;
  /** What to tell the developer (no board, permission refused, …), or null. */
  message: string | null;
  /** Several boards plugged in: the developer chooses one. */
  choices: UsbSerialDevice[] | null;
  connect: () => Promise<void>;
  choose: (device: UsbSerialDevice) => Promise<void>;
  reset: () => void;
}

/** `onPort` gets a port for the chosen board (not opened yet: the setup flow opens it). */
export function useBoardConnection(onPort: (port: UsbSerialPortLike, device: UsbSerialDevice) => void): BoardConnection {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [choices, setChoices] = useState<UsbSerialDevice[] | null>(null);
  const busyRef = useRef(false);
  const onPortRef = useRef(onPort);
  useEffect(() => {
    onPortRef.current = onPort;
  }, [onPort]);

  const prepare = useCallback(async (device: UsbSerialDevice) => {
    const native = usbSerial();
    if (!native) return;
    const allowed = await native.requestPermission(device.deviceId);
    if (!allowed) {
      setMessage(PERMISSION_DENIED_TEXT);
      return;
    }
    setChoices(null);
    setMessage(null);
    onPortRef.current(createUsbSerialPort({ ...device, hasPermission: true }, native), device);
  }, []);

  const run = useCallback(async (task: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setMessage(setupFailureText(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const connect = useCallback(
    () =>
      run(async () => {
        setMessage(null);
        setChoices(null);
        const devices = (await usbSerial()?.listDevices()) ?? [];
        if (devices.length === 0) setMessage(NO_BOARD_TEXT);
        else if (devices.length === 1) await prepare(devices[0]);
        else setChoices(devices);
      }),
    [prepare, run]
  );

  const choose = useCallback((device: UsbSerialDevice) => run(() => prepare(device)), [prepare, run]);
  const reset = useCallback(() => {
    setMessage(null);
    setChoices(null);
  }, []);

  // "No board found" goes away by itself when a board is plugged in.
  const waitingForBoard = message === NO_BOARD_TEXT;
  useEffect(() => {
    if (!waitingForBoard) return;
    const sub = onAttached(() => void connect());
    return () => sub?.remove();
  }, [waitingForBoard, connect]);

  return { busy, message, choices, connect, choose, reset };
}

/** The boards to choose from (44 pt rows) when more than one is plugged in. */
export function BoardChooser({ choices, busy, onChoose }: { choices: UsbSerialDevice[]; busy: boolean; onChoose: (d: UsbSerialDevice) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: SPACING.sm }}>
      <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>{CHOOSE_BOARD_TEXT}</Text>
      {choices.map((d) => (
        <Button
          key={d.deviceId}
          variant="secondary"
          label={boardLabel(d)}
          accessibilityLabel={`Use ${boardLabel(d)}`}
          icon={<Usb size={16} color={colors.foreground} />}
          disabled={busy}
          onPress={() => onChoose(d)}
          style={{ justifyContent: "flex-start" }}
        />
      ))}
    </View>
  );
}

/** Step 2 of the setup: "Connect", the chooser and what went wrong. */
export function BoardConnectPanel({ connection, text }: { connection: BoardConnection; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: SPACING.md }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACING.md }}>
        <View style={{ width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.brandSoft }}>
          <Usb size={18} color={colors.primary} />
        </View>
        <Text style={[TYPE.body, { color: colors.foreground, flex: 1, paddingTop: 8 }]}>{text}</Text>
      </View>
      <Button size="lg" label="Connect" icon={<Usb size={18} color={colors.primaryForeground} />} loading={connection.busy} onPress={() => void connection.connect()} />
      {connection.choices ? <BoardChooser choices={connection.choices} busy={connection.busy} onChoose={(d) => void connection.choose(d)} /> : null}
      {connection.message ? (
        <Text accessibilityRole="alert" style={[TYPE.body, { color: colors.mutedForeground }]}>
          {connection.message}
        </Text>
      ) : null}
    </View>
  );
}
