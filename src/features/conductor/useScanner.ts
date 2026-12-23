/**
 * Pass scanner logic (platform src/components/scanner/useQrPassScanner.ts):
 * scan or type → server PREVIEW_VERIFY → face check → CONFIRM_BOARDING (or hold seat / not a match).
 * Offline: riders on the cached chart can be checked against their photo and boarded as a queued manual mark
 * (see ./scan.ts for why that is safe); anyone else is refused until the phone is online.
 */
import { useCallback, useRef, useState } from "react";
import { onlineManager, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { api, isApiError } from "@/api/client";
import { useHoldSeat } from "@/features/crew/api";
import { crewKeys } from "@/features/crew/keys";
import { useAttendanceOutbox } from "@/features/crew/outbox";
import type { Rider } from "@/features/crew/derive";
import { ScanResponseSchema, type DutyTrip } from "@/features/crew/schemas";
import { matchOffline } from "./scan";

export interface PendingCheck {
  /** server: pass verified online. offline: matched on the cached chart. teacher: teacher row from the chart. */
  source: "server" | "offline" | "teacher";
  rawCode: string;
  studentId: string;
  fullName: string;
  studentIdCode: string;
  photoUrl: string;
  department: string;
  semester: string;
  seat: string;
  rider?: Rider;
}

export type ScanStatus = "APPROVED" | "QUEUED" | "DUPLICATE" | "REJECTED";
export interface ScanResult {
  status: ScanStatus;
  title: string;
  message: string;
  photoUrl?: string;
  at: number;
}

const buzz = (t: Haptics.NotificationFeedbackType) => void Haptics.notificationAsync(t).catch(() => {});

function fromRider(r: Rider, source: PendingCheck["source"]): PendingCheck {
  return {
    source,
    rawCode: r.reservationId,
    studentId: r.studentId,
    fullName: r.fullName || "Name not set",
    studentIdCode: r.studentIdCode,
    photoUrl: r.photoUrl,
    department: r.className,
    semester: "",
    seat: r.seat || "No seat yet",
    rider: r,
  };
}

export function useScanner(trip: DutyTrip, riders: Rider[]) {
  const qc = useQueryClient();
  const outbox = useAttendanceOutbox();
  const hold = useHoldSeat(trip.id, trip.bus.id);
  const [processing, setProcessing] = useState(false);
  const [pending, setPending] = useState<PendingCheck | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const body = { tripId: trip.id, busId: trip.bus.id };

  const done = (r: Omit<ScanResult, "at">) => {
    setResult({ ...r, at: Date.now() });
    buzz(
      r.status === "APPROVED" || r.status === "QUEUED"
        ? Haptics.NotificationFeedbackType.Success
        : r.status === "DUPLICATE"
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Error
    );
  };

  const offlineCheck = useCallback(
    (raw: string) => {
      const m = matchOffline(raw, riders);
      if (m.kind === "boarded") {
        done({ status: "DUPLICATE", title: m.rider.fullName, message: `Already boarded: ${m.rider.fullName} is checked in on this run.`, photoUrl: m.rider.photoUrl });
      } else if (m.kind === "rider") {
        setPending(fromRider(m.rider, m.rider.kind === "TEACHER" ? "teacher" : "offline"));
      } else {
        done({
          status: "REJECTED",
          title: "Cannot check offline",
          message: "No connection, and this pass is not on your passenger list. Ask the student to wait until the phone is online, or call the transport office.",
        });
      }
    },
    [riders]
  );

  const verify = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code || processing || pending) return;
      const now = Date.now();
      if (last.current.code === code && now - last.current.at < 2500) return;
      last.current = { code, at: now };
      setResult(null);
      if (!onlineManager.isOnline()) return offlineCheck(code);
      setProcessing(true);
      try {
        const r = await api.post("/api/boarding/scan", { action: "PREVIEW_VERIFY", qrData: code, ...body }, { schema: ScanResponseSchema });
        const s = r.student;
        setPending({
          source: "server",
          rawCode: code,
          studentId: s?.id ?? "",
          fullName: s?.fullName || "Student",
          studentIdCode: s?.studentIdCode || "",
          photoUrl: s?.photoUrl || "",
          department: s?.department || "",
          semester: s?.semester != null ? String(s.semester) : "",
          seat: r.booking?.passengerType === "STANDING_TILL_MERGE" ? "Standing (till merge stop)" : r.booking?.seatNumber || "No seat yet",
        });
      } catch (e) {
        if (isApiError(e) && e.offline) return offlineCheck(code);
        const msg = e instanceof Error ? e.message : "This pass could not be verified.";
        if (isApiError(e) && e.status === 409) done({ status: "DUPLICATE", title: "Already boarded", message: msg });
        else done({ status: "REJECTED", title: "Not allowed", message: msg || "This pass could not be verified. Do not let the student board on it." });
      } finally {
        setProcessing(false);
      }
    },
    [processing, pending, offlineCheck, trip.id, trip.bus.id]
  );

  /** Board without a pass from the "Not checked in" list (same server check, via the booking id). */
  const pick = useCallback(
    (r: Rider) => {
      if (r.kind === "TEACHER") {
        setResult(null);
        setPending(fromRider(r, "teacher"));
        return;
      }
      void verify(r.reservationId);
    },
    [verify]
  );

  const saveOffline = async (p: PendingCheck) => {
    const r = await outbox.mark({ tripId: trip.id, studentId: p.studentId, studentName: p.fullName, status: "BOARDED" });
    if (!r.ok) done({ status: "REJECTED", title: p.fullName, message: r.error });
    else
      done({
        status: r.queued ? "QUEUED" : "APPROVED",
        title: p.fullName,
        message: r.queued ? "Saved offline. Boarding is sent when the phone is back online." : `Boarded. ${p.seat !== "No seat yet" ? `Seat ${p.seat}.` : "No seat yet."}`,
        photoUrl: p.photoUrl,
      });
  };

  const confirm = useCallback(async () => {
    const p = pending;
    if (!p) return;
    setProcessing(true);
    try {
      if (p.source !== "server") return await saveOffline(p);
      const r = await api.post("/api/boarding/scan", { action: "CONFIRM_BOARDING", qrData: p.rawCode, ...body }, { schema: ScanResponseSchema });
      const seat = r.booking?.passengerType === "STANDING_TILL_MERGE" ? null : r.booking?.seatNumber;
      done({
        status: "APPROVED",
        title: p.fullName,
        message: r.booking?.passengerType === "STANDING_TILL_MERGE" ? "Boarded. Standing until the merge stop." : seat ? `Boarded. Seat ${seat}.` : "Boarded. No seat yet.",
        photoUrl: p.photoUrl,
      });
      void qc.invalidateQueries({ queryKey: crewKeys.duty() });
    } catch (e) {
      const rider = riders.find((x) => x.studentId === p.studentId);
      if (isApiError(e) && e.offline && rider) return await saveOffline({ ...p, rider });
      if (isApiError(e) && e.status === 409) done({ status: "DUPLICATE", title: p.fullName, message: `Already boarded: ${p.fullName} was checked in earlier. This scan was not counted.`, photoUrl: p.photoUrl });
      else done({ status: "REJECTED", title: p.fullName, message: e instanceof Error ? e.message : "Could not save the boarding. Scan again or mark the student on the passenger list." });
    } finally {
      setPending(null);
      setProcessing(false);
    }
  }, [pending, riders, trip.id, trip.bus.id]);

  /** Seat hold: the student may walk around campus; their phone rings before the bus leaves. Online only. */
  const holdSeat = useCallback(async () => {
    const p = pending;
    if (!p || p.source !== "server") return;
    setProcessing(true);
    try {
      await hold.mutateAsync(p.studentId);
      done({
        status: "APPROVED",
        title: p.fullName,
        message: `Seat held. ${p.fullName} can walk around campus without leaving a bag on the seat. Their phone rings when the bus is about to leave.`,
        photoUrl: p.photoUrl,
      });
      setPending(null);
      setProcessing(false);
    } catch {
      // Like the web: when the hold cannot be saved, board normally.
      setProcessing(false);
      await confirm();
    }
  }, [pending, confirm]);

  const reject = useCallback(() => {
    const p = pending;
    if (!p) return;
    done({ status: "REJECTED", title: p.fullName, message: `Not allowed to board: the face does not match the photo on file for ${p.fullName}.` });
    setPending(null);
  }, [pending]);

  return { processing, pending, result, setResult, verify, pick, confirm, holdSeat, reject, cancel: () => setPending(null) };
}
