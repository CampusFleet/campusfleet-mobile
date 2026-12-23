/**
 * Schedule a one-off commuter run (web TransportAdminTripForm): date, route, shift, bus, optional crew.
 * Saved by the dispatch route (overlap checks + audit log): POST /api/transport-manager/dispatch { action: "ADD" }.
 */
import { useEffect, useState } from "react";
import { Text } from "react-native";
import { api } from "@/api/client";
import { Alert, Field, Input } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction, useClientState, useShifts } from "../api";
import { formatTime, isDate, istDay } from "../lib/format";
import { errorText, OptionPicker } from "./controls";
import { FormSheet } from "./FormSheet";

export interface TripFormValues {
  date: string;
  routeId: string;
  shiftId: string;
  busId: string;
  driverId: string;
  conductorId: string;
}

export function TripForm({
  open,
  onClose,
  initial,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  initial?: Partial<TripFormValues>;
  onDone: (message: string) => void;
}) {
  const { colors } = useTheme();
  const cs = useClientState();
  const shifts = useShifts();
  const blank: TripFormValues = { date: istDay(), routeId: "", shiftId: "", busId: "", driverId: "", conductorId: "" };
  const [v, setV] = useState<TripFormValues>({ ...blank, ...initial });
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setV({ ...blank, ...initial });
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const add = useAction(
    (x: TripFormValues) =>
      api.post<{ tripId?: string }>("/api/transport-manager/dispatch", {
        action: "ADD",
        date: x.date.trim(),
        routeId: x.routeId,
        shiftId: x.shiftId,
        busId: Number(x.busId),
        driverId: x.driverId || null,
        conductorId: x.conductorId || null,
        isSpecial: false,
      }),
    { invalidate: [["ta", "trip-days"], taKeys.tripDay(v.date.trim()), taKeys.fleetLive, taKeys.fleetPlan], clientState: true }
  );
  const routes = (cs.data?.routes || []).filter((r) => r.routeKind !== "INTER_CAMPUS");
  const shiftList = (shifts.data || []).filter((s) => s.isActive !== false && !s.isSpecial && s.direction !== "CAMPUS_TO_CAMPUS");
  const buses = cs.data?.buses || [];
  const staff = cs.data?.staff || [];
  const submit = () => {
    if (!isDate(v.date)) return setError("Enter the date as YYYY-MM-DD.");
    if (!v.routeId || !v.shiftId || !v.busId) return setError("Choose a route, a shift and a bus.");
    if (v.driverId && v.driverId === v.conductorId) return setError("The driver and the conductor must be different people.");
    setError(null);
    const shift = shiftList.find((s) => s.id === v.shiftId);
    add.mutate(v, {
      onSuccess: () => {
        onClose();
        onDone(`Trip scheduled at ${shift ? formatTime(shift.startTime) : "the departure time"} on ${v.date}.`);
      },
      onError: (e) => setError(errorText(e)),
    });
  };
  return (
    <FormSheet open={open} title="Schedule trip" onClose={onClose} primaryLabel="Schedule trip" onPrimary={submit} primaryLoading={add.isPending}>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>A one-off commuter run. The nightly plan schedules the regular runs by itself.</Text>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Field label="Date" hint="YYYY-MM-DD">
        <Input value={v.date} onChangeText={(date) => setV({ ...v, date })} keyboardType="numbers-and-punctuation" maxLength={10} />
      </Field>
      <OptionPicker
        label="Route"
        value={v.routeId}
        onChange={(routeId) => setV({ ...v, routeId })}
        placeholder="Choose a route"
        searchable
        options={routes.map((r) => ({ value: r.id, label: r.name, hint: r.code || undefined }))}
        emptyText="Create a route in Setup → Routes and stops first."
      />
      <OptionPicker
        label="Shift"
        value={v.shiftId}
        onChange={(shiftId) => setV({ ...v, shiftId })}
        placeholder={shiftList.length ? "Choose a shift" : "No shifts yet"}
        options={shiftList.map((s) => ({ value: s.id, label: s.name, hint: `${formatTime(s.startTime)} to ${formatTime(s.endTime)}` }))}
      />
      <OptionPicker
        label="Bus"
        value={v.busId}
        onChange={(busId) => setV({ ...v, busId })}
        placeholder="Choose a bus"
        searchable
        options={buses.map((b) => ({ value: String(b.id), label: `Bus ${b.busNumber}`, hint: `${b.registrationNo || "Plate not set"} · ${b.capacity} seats` }))}
      />
      <OptionPicker
        label="Driver (optional)"
        value={v.driverId}
        onChange={(driverId) => setV({ ...v, driverId })}
        searchable
        options={[{ value: "", label: "No driver" }, ...staff.filter((s) => s.role === "driver").map((d) => ({ value: d.id, label: d.fullName, hint: d.phone || undefined }))]}
      />
      <OptionPicker
        label="Conductor (optional)"
        value={v.conductorId}
        onChange={(conductorId) => setV({ ...v, conductorId })}
        searchable
        options={[
          { value: "", label: "No conductor" },
          ...staff.filter((s) => s.role === "conductor" || s.role === "driver").map((c) => ({ value: c.id, label: c.fullName, hint: c.role === "driver" ? "Driver" : "Conductor" })),
        ]}
      />
    </FormSheet>
  );
}
