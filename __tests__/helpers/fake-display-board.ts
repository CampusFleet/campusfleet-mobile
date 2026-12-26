/// <reference types="node" />
/**
 * A door display board in memory, on the far side of the USB cable: it reads what the phone writes and answers in
 * protocol v1, the way the firmware does (campusfleet-bus-display components/cf_core). Ported from platform
 * src/test/helpers/fake-display-board.ts, but talking bytes so the app's USB port adapter sits in between.
 */
import crypto from "crypto";
import { asciiBytes, concatBytes, toHex } from "@/core/bus-display/bytes";
import {
  DEVICE_ERROR,
  FLAG,
  HPKE_INFO,
  MSG,
  createLineSplitter,
  decodeEnvelopeContent,
  decodeFrameLine,
  displayCodeText,
  encodeDeviceError,
  encodeInfo,
  encodeProvisioned,
  encodeStatusReply,
} from "@/core/bus-display/protocol";
import { deriveKeyPair, displayToken, openAuth } from "./bus-display-server";

export interface FakeBoardOptions {
  serverSealPublicKey: Uint8Array;
  firmwareVersion?: string;
  clockFound?: boolean;
  /** Board clock minus real time. */
  clockOffsetMs?: number;
  /** Prints a boot log line before its INFO answer (not a frame). */
  noise?: boolean;
  now?: () => number;
}

export function createFakeDisplayBoard(opts: FakeBoardOptions) {
  const now = opts.now ?? (() => Date.now());
  const device = deriveKeyPair(crypto.randomBytes(32));
  const state = {
    nonce: crypto.randomBytes(16),
    clockOffsetMs: opts.clockOffsetMs ?? 0,
    bus: null as null | { busId: number; keyVersion: number; keyHex: string; busNumber: string },
    frames: 0,
  };
  let send: (bytes: Uint8Array) => void = () => {};
  const emit = (line: string) => {
    const body = asciiBytes(line.slice(0, -1));
    if (body) setTimeout(() => send(concatBytes(body, Uint8Array.of(10))), 1);
  };
  const flags = () => (state.bus ? FLAG.SET_UP : 0) | (opts.clockFound === false ? 0 : FLAG.CLOCK_FOUND | FLAG.CLOCK_VALID) | FLAG.SCREEN;
  const boardTime = () => now() + state.clockOffsetMs;
  const onLine = createLineSplitter((line) => {
    const f = decodeFrameLine(line);
    if (!f || !f.ok) return;
    state.frames++;
    if (f.type === MSG.HELLO && f.payload.length === 16) {
      if (opts.noise) emit("I (812) cf_app: hello from the boot log\n");
      emit(
        encodeInfo({
          protocol: 1,
          chip: 1,
          chipRevision: 301,
          mac: "24:6F:28:AA:BB:CC",
          publicKey: device.pk,
          deviceNonce: state.nonce,
          hostNonce: f.payload,
          flags: flags(),
          busId: state.bus?.busId ?? 0,
          keyVersion: state.bus?.keyVersion ?? 0,
          timeMs: boardTime(),
          firmwareVersion: opts.firmwareVersion ?? "1.0.0",
          busNumber: state.bus?.busNumber ?? "",
        })
      );
    } else if (f.type === MSG.PROVISION) {
      const elapsed = (f.payload[0] << 8) | f.payload[1];
      const envLen = (f.payload[2] << 8) | f.payload[3];
      const envelope = f.payload.subarray(4);
      if (envelope.length !== envLen) return emit(encodeDeviceError(MSG.PROVISION, DEVICE_ERROR.BAD_PAYLOAD, "Bad length"));
      const pt = openAuth({ envelope, skR: device.sk, pkS: opts.serverSealPublicKey, info: Buffer.from(HPKE_INFO) });
      const content = pt ? decodeEnvelopeContent(pt) : null;
      if (!content) return emit(encodeDeviceError(MSG.PROVISION, DEVICE_ERROR.SEAL_INVALID, "Not sealed for this board"));
      if (!Buffer.from(content.deviceNonce).equals(state.nonce)) return emit(encodeDeviceError(MSG.PROVISION, DEVICE_ERROR.NONCE_MISMATCH, "Old envelope"));
      if (opts.clockFound === false) return emit(encodeDeviceError(MSG.PROVISION, DEVICE_ERROR.CLOCK, "Clock module not found"));
      const keyHex = toHex(content.busKey);
      state.bus = { busId: content.busId, keyVersion: content.keyVersion, keyHex, busNumber: content.busNumber };
      state.clockOffsetMs = content.serverTimeMs + Math.min(elapsed, 10_000) - now();
      state.nonce = crypto.randomBytes(16);
      const idHex = toHex(content.provisionId);
      const proof = crypto.createHmac("sha256", keyHex).update(`CFLEET-ACK:${idHex}:${content.busId}:${content.keyVersion}`).digest().subarray(0, 16);
      emit(encodeProvisioned({ provisionId: content.provisionId, busId: content.busId, keyVersion: content.keyVersion, proof, timeMs: boardTime(), flags: flags(), deviceNonce: state.nonce }));
    } else if (f.type === MSG.STATUS && f.payload.length === 16) {
      const block = Math.floor(boardTime() / 2000);
      const code = state.bus ? displayCodeText(state.bus.busId, block, displayToken(state.bus.keyHex, state.bus.busId, block)) : "";
      emit(encodeStatusReply({ hostNonce: f.payload, flags: flags(), busId: state.bus?.busId ?? 0, keyVersion: state.bus?.keyVersion ?? 0, timeMs: boardTime(), temperatureC: 24.25, code }));
    } else {
      emit(encodeDeviceError(f.type, DEVICE_ERROR.UNSUPPORTED, "Unknown message"));
    }
  });
  return {
    state,
    devicePublicKey: device.pk,
    /** Bytes the phone wrote. */
    receive: (bytes: Uint8Array) => onLine(bytes),
    /** Where the board's answers go (the fake USB module's receive buffer). */
    connect(sendToHost: (bytes: Uint8Array) => void) {
      send = sendToHost;
    },
  };
}
