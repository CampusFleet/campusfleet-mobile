/// <reference types="node" />
/**
 * The server side of the door display setup without a database, for tests: HPKE seal (RFC 9180 Auth mode, X25519,
 * HKDF-SHA256, AES-128-GCM) and the key rules, ported from platform src/lib/bus-display/hpke.ts and keys.ts (Node
 * crypto, server only; the app never has these). `fakeSetupServer()` is a SetupApi like platform
 * src/test/bus-display-setup-flow.test.ts.
 */
import crypto from "crypto";
import { fromBase64Url, toBase64Url } from "@/core/bus-display/bytes";
import { HPKE_INFO, STEP_SECONDS, encodeEnvelopeContent, parseDisplayCode, uuidToBytes } from "@/core/bus-display/protocol";
import type { SetupApi } from "@/core/bus-display/setup-flow";
import type { BusDisplayInfo } from "@/core/bus-display/api-types";

// ─── HPKE (hpke.ts) ────────────────────────────────────────────────────────

const KEM_ID = 0x0020;
const KDF_ID = 0x0001;
const AEAD_ID = 0x0001;
const MODE_AUTH = 0x02;
const NH = 32;
const NK = 16;
const NN = 12;
const NT = 16;
const NPK = 32;
const EMPTY = Buffer.alloc(0);
const text = (s: string) => Buffer.from(s, "utf8");
function i2osp(n: number, width: number): Buffer {
  const b = Buffer.alloc(width);
  for (let i = width - 1; i >= 0; i--) {
    b[i] = n & 0xff;
    n = Math.floor(n / 256);
  }
  return b;
}
const KEM_SUITE = Buffer.concat([text("KEM"), i2osp(KEM_ID, 2)]);
const HPKE_SUITE = Buffer.concat([text("HPKE"), i2osp(KEM_ID, 2), i2osp(KDF_ID, 2), i2osp(AEAD_ID, 2)]);
const extract = (salt: Buffer, ikm: Buffer) => crypto.createHmac("sha256", salt.length ? salt : Buffer.alloc(NH)).update(ikm).digest();
function expand(prk: Buffer, info: Buffer, length: number): Buffer {
  const blocks: Buffer[] = [];
  let t: Buffer = EMPTY;
  for (let i = 1; blocks.length * NH < length; i++) {
    t = crypto.createHmac("sha256", prk).update(Buffer.concat([t, info, Buffer.of(i)])).digest();
    blocks.push(t);
  }
  return Buffer.concat(blocks).subarray(0, length);
}
const labeledExtract = (suite: Buffer, salt: Buffer, label: string, ikm: Buffer) => extract(salt, Buffer.concat([text("HPKE-v1"), suite, text(label), ikm]));
const labeledExpand = (suite: Buffer, prk: Buffer, label: string, info: Buffer, length: number) =>
  expand(prk, Buffer.concat([i2osp(length, 2), text("HPKE-v1"), suite, text(label), info]), length);
const PKCS8_X25519 = Buffer.from("302e020100300506032b656e04220420", "hex");
const SPKI_X25519 = Buffer.from("302a300506032b656e032100", "hex");
const privateKeyObject = (sk: Uint8Array) => crypto.createPrivateKey({ key: Buffer.concat([PKCS8_X25519, Buffer.from(sk)]), format: "der", type: "pkcs8" });
const publicKeyObject = (pk: Uint8Array) => crypto.createPublicKey({ key: Buffer.concat([SPKI_X25519, Buffer.from(pk)]), format: "der", type: "spki" });
function x25519PublicKey(sk: Uint8Array): Buffer {
  const der = crypto.createPublicKey(privateKeyObject(sk)).export({ format: "der", type: "spki" }) as Buffer;
  return Buffer.from(der.subarray(der.length - NPK));
}
function dh(sk: Uint8Array, pk: Uint8Array): Buffer {
  const out = crypto.diffieHellman({ privateKey: privateKeyObject(sk), publicKey: publicKeyObject(pk) });
  if (out.every((b) => b === 0)) throw new Error("all-zero shared secret");
  return out;
}
export function deriveKeyPair(ikm: Uint8Array): { sk: Buffer; pk: Buffer } {
  const dkpPrk = labeledExtract(KEM_SUITE, EMPTY, "dkp_prk", Buffer.from(ikm));
  const sk = labeledExpand(KEM_SUITE, dkpPrk, "sk", EMPTY, 32);
  return { sk, pk: x25519PublicKey(sk) };
}
const extractAndExpand = (dhValue: Buffer, kemContext: Buffer) => labeledExpand(KEM_SUITE, labeledExtract(KEM_SUITE, EMPTY, "eae_prk", dhValue), "shared_secret", kemContext, 32);
function keySchedule(sharedSecret: Buffer, info: Buffer) {
  const ctx = Buffer.concat([Buffer.of(MODE_AUTH), labeledExtract(HPKE_SUITE, EMPTY, "psk_id_hash", EMPTY), labeledExtract(HPKE_SUITE, EMPTY, "info_hash", info)]);
  const secret = labeledExtract(HPKE_SUITE, sharedSecret, "secret", EMPTY);
  return { key: labeledExpand(HPKE_SUITE, secret, "key", ctx, NK), baseNonce: labeledExpand(HPKE_SUITE, secret, "base_nonce", ctx, NN) };
}
/** Single-shot Auth-mode seal: `enc || ciphertext` (the display's envelope wire format). */
export function sealAuth(o: { pkR: Uint8Array; skS: Uint8Array; info: Uint8Array; plaintext: Uint8Array }): Buffer {
  const eph = deriveKeyPair(crypto.randomBytes(32));
  const pkS = x25519PublicKey(o.skS);
  const ks = keySchedule(extractAndExpand(Buffer.concat([dh(eph.sk, o.pkR), dh(o.skS, o.pkR)]), Buffer.concat([eph.pk, Buffer.from(o.pkR), pkS])), Buffer.from(o.info));
  const c = crypto.createCipheriv("aes-128-gcm", ks.key, ks.baseNonce);
  c.setAAD(EMPTY);
  return Buffer.concat([eph.pk, c.update(Buffer.from(o.plaintext)), c.final(), c.getAuthTag()]);
}
/** What the board does with an envelope. null when it does not authenticate. */
export function openAuth(o: { envelope: Uint8Array; skR: Uint8Array; pkS: Uint8Array; info: Uint8Array }): Buffer | null {
  if (o.envelope.length < NPK + NT) return null;
  try {
    const enc = o.envelope.subarray(0, NPK);
    const pkR = x25519PublicKey(o.skR);
    const ks = keySchedule(extractAndExpand(Buffer.concat([dh(o.skR, enc), dh(o.skR, o.pkS)]), Buffer.concat([Buffer.from(enc), pkR, Buffer.from(o.pkS)])), Buffer.from(o.info));
    const ct = o.envelope.subarray(NPK);
    const d = crypto.createDecipheriv("aes-128-gcm", ks.key, ks.baseNonce);
    d.setAAD(EMPTY);
    d.setAuthTag(Buffer.from(ct.subarray(ct.length - NT)));
    return Buffer.concat([d.update(Buffer.from(ct.subarray(0, ct.length - NT))), d.final()]);
  } catch {
    return null;
  }
}

// ─── Keys (keys.ts) ────────────────────────────────────────────────────────

const hkdf32 = (ikm: Buffer, info: string) => Buffer.from(crypto.hkdfSync("sha256", ikm, Buffer.alloc(0), Buffer.from(info, "utf8"), 32));
export const sealKeyPair = (secret: Buffer) => deriveKeyPair(hkdf32(secret, "campusfleet/bus-display/seal/v1"));
export const busKeyHex = (busId: number, keyVersion: number, secret: Buffer) =>
  crypto.createHmac("sha256", hkdf32(secret, "campusfleet/bus-display/key-master/v1")).update(`CFLEET-DISPLAY-KEY:v1:${busId}:${keyVersion}`).digest().subarray(0, 16).toString("hex");
export const displayToken = (keyHex: string, busId: number | string, block: number) =>
  crypto.createHmac("sha256", keyHex).update(`CFLEET:${busId}:${block}`).digest().subarray(0, 8).toString("hex").toUpperCase();
export function setupProof(keyHex: string, provisionId: string, busId: number, keyVersion: number): Buffer {
  const idHex = Buffer.from(uuidToBytes(provisionId)).toString("hex");
  return crypto.createHmac("sha256", keyHex).update(`CFLEET-ACK:${idHex}:${busId}:${keyVersion}`).digest().subarray(0, 16);
}

// ─── Fake server ───────────────────────────────────────────────────────────

const display = (over: Partial<BusDisplayInfo> = {}): BusDisplayInfo => ({
  id: "d1",
  status: "ACTIVE",
  keyVersion: 1,
  deviceId: "24:6F:28:AA:BB:CC",
  firmwareVersion: "1.0.0",
  setUpAt: null,
  setUpBy: null,
  lastCheckedAt: null,
  lastScanAt: null,
  clockOffsetMs: 0,
  ...over,
});

/** SetupApi of a server holding `secret` (same crypto as the platform's service.ts). Bus number is always 44. */
export function fakeSetupServer(secret: Buffer) {
  const setups = new Map<string, { busId: number; keyVersion: number; active: boolean }>();
  let version = 0;
  const api: SetupApi & { setups: typeof setups } = {
    setups,
    async provision(body) {
      const id = crypto.randomUUID();
      version += 1;
      setups.set(id, { busId: body.busId, keyVersion: version, active: false });
      const plaintext = encodeEnvelopeContent({
        provisionId: uuidToBytes(id),
        deviceNonce: fromBase64Url(body.device.nonce)!,
        busId: body.busId,
        keyVersion: version,
        busKey: Buffer.from(busKeyHex(body.busId, version, secret), "hex"),
        serverTimeMs: Date.now(),
        stepSeconds: STEP_SECONDS,
        busNumber: "44",
      });
      const envelope = sealAuth({ pkR: fromBase64Url(body.device.publicKey)!, skS: sealKeyPair(secret).sk, info: Buffer.from(HPKE_INFO, "utf8"), plaintext });
      return { success: true, provisionId: id, envelope: toBase64Url(envelope), busNumber: 44, keyVersion: version, serverTimeMs: Date.now() };
    },
    async confirm(id, body) {
      const s = setups.get(id)!;
      const expected = setupProof(busKeyHex(s.busId, s.keyVersion, secret), id, s.busId, s.keyVersion);
      if (!crypto.timingSafeEqual(expected, Buffer.from(body.proof, "hex"))) throw new Error("bad proof");
      let replaced = false;
      for (const other of setups.values()) {
        if (other.busId === s.busId && other.active) replaced = true;
        if (other.busId === s.busId) other.active = false;
      }
      s.active = true;
      return { success: true, busNumber: 44, replacedOldDisplay: replaced, display: display({ keyVersion: s.keyVersion }) };
    },
    async check(body) {
      const c = parseDisplayCode(body.code);
      const s = Array.from(setups.values()).find((x) => x.active && String(x.busId) === c?.busId);
      if (!c || !s) return { success: false, code: "NO_DISPLAY", message: "no display" };
      if (displayToken(busKeyHex(s.busId, s.keyVersion, secret), s.busId, c.block) !== c.token) return { success: false, code: "WRONG_KEY", message: "wrong key" };
      // offsetFromDevice (clock.ts): the board's clock when it answered, plus how long ago that was, minus now.
      const offset = Math.round(body.deviceTimeMs! + Math.max(0, Math.min(body.ageMs ?? 0, 30_000)) - Date.now());
      return { success: true, busNumber: 44, clockOffsetMs: offset, display: display({ keyVersion: s.keyVersion, clockOffsetMs: offset }) };
    },
    async firmwareFile() {
      throw new Error("not used");
    },
  };
  return api;
}
