/**
 * Driver GPS state for the Duty screen: permission, a live on-screen fix (also before the trip starts, like the
 * web console), and the background broadcast that follows the trip (start → share, end → stop).
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { onlineManager } from "@tanstack/react-query";
import * as Location from "expo-location";
import { useIsFocused } from "expo-router";
import type { DutyTrip } from "@/features/crew/schemas";
import { fixFromLocation, type GpsFix, type GpsSession } from "./gps-core";
import {
  flushGpsQueue,
  getGpsStatus,
  gpsPermission,
  isDriverGpsRunning,
  readGpsSession,
  requestGpsPermission,
  startDriverGps,
  stopDriverGps,
  subscribeGpsStatus,
  updateGpsSession,
  type GpsPermission,
} from "./location-task";

export function sessionFor(trip: DutyTrip, driverName: string | null | undefined): GpsSession {
  return {
    tripId: trip.id,
    busId: trip.bus.id,
    busNumber: String(trip.bus.busNumber),
    driverName: driverName ?? null,
    stops: [...(trip.route?.stops ?? [])]
      .sort((a, b) => a.order - b.order)
      .map((s) => ({ stopId: s.stopId, name: s.name, latitude: s.latitude ?? null, longitude: s.longitude ?? null })),
    stopIndex: trip.currentStopIndex ?? 0,
    lastAdvancedStopId: null,
  };
}

export function useDriverGps(trip: DutyTrip | null, driverName: string | null | undefined) {
  const status = useSyncExternalStore(subscribeGpsStatus, getGpsStatus, getGpsStatus);
  const [permission, setPermission] = useState<GpsPermission | null>(null);
  const [screenFix, setScreenFix] = useState<GpsFix | null>(null);
  const [searching, setSearching] = useState(false);
  const focused = useIsFocused();
  const running = trip?.status === "IN_PROGRESS";
  const resumeTried = useRef<string | null>(null);

  const refreshPermission = useCallback(async () => setPermission(await gpsPermission()), []);
  useEffect(() => {
    void refreshPermission();
    const sub = AppState.addEventListener("change", (s) => s === "active" && void refreshPermission());
    return () => sub.remove();
  }, [refreshPermission]);

  // On-screen fix while Duty is open (speed, accuracy, distance to the next stop).
  const canWatch = focused && (permission === "granted-always" || permission === "granted-foreground");
  useEffect(() => {
    if (!canWatch) return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    setSearching(true);
    void Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 3000, distanceInterval: 5 }, (loc) => {
      setSearching(false);
      setScreenFix(fixFromLocation(loc));
    })
      .then((s) => {
        if (cancelled) s.remove();
        else sub = s;
      })
      .catch(() => setSearching(false));
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [canWatch]);

  // The broadcast follows the trip: resume after an app restart while running, stop when the run is over.
  useEffect(() => {
    void (async () => {
      const session = await readGpsSession();
      const active = await isDriverGpsRunning();
      if (!running || !trip) {
        if (active || session) await stopDriverGps();
        return;
      }
      if (session && session.tripId !== trip.id) await stopDriverGps();
      if (session?.tripId === trip.id && session.stopIndex !== (trip.currentStopIndex ?? 0)) {
        await updateGpsSession({ stopIndex: trip.currentStopIndex ?? 0 });
      }
      const allowed = permission === "granted-always" || permission === "granted-foreground";
      if (!active && allowed && resumeTried.current !== trip.id && AppState.currentState === "active") {
        resumeTried.current = trip.id;
        await startDriverGps(sessionFor(trip, driverName)).catch(() => {});
      }
    })();
  }, [running, trip, permission, driverName]);

  // Network back: send what was queued.
  useEffect(() => onlineManager.subscribe((online) => online && void flushGpsQueue()), []);

  const request = useCallback(async () => {
    const p = await requestGpsPermission();
    setPermission(p);
    return p;
  }, []);

  const fix = [screenFix, status.lastFix].filter(Boolean).sort((a, b) => b!.at - a!.at)[0] ?? null;
  return {
    permission,
    request,
    refreshPermission,
    fix,
    searching,
    status,
    start: (t: DutyTrip) => startDriverGps(sessionFor(t, driverName)),
    stop: stopDriverGps,
  };
}
