/**
 * Add / edit a bus with its real seat map (web TransportAdminBusForm + seat-map PUT). Capacity, layout and rows
 * always follow the seat map. Saves the bus, then the seat map in one server transaction (frees bookings on
 * removed seats).
 */
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Minus, Plus } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Field, IconButton, Input, Segmented } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction } from "../api";
import { parseSeatLayout, patchSeatMap, seatsFromMap, templateSeatMap } from "../lib/seat-map";
import type { Bus, SeatMap } from "../types";
import { Chips, errorText, Row, ToggleRow } from "./controls";
import { FormSheet } from "./FormSheet";
import { SeatGrid } from "./SeatGrid";

const PRESETS = [
  { label: "2+2 standard", layout: "2x2" },
  { label: "3+2 high capacity", layout: "3x2" },
  { label: "2+3 high capacity", layout: "2x3" },
];

interface Form {
  busNumber: string;
  registrationNo: string;
  model: string;
  status: string;
  gpsDeviceId: string;
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const { colors } = useTheme();
  return (
    <Field label={label}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <IconButton label={`Fewer ${label.toLowerCase()}`} icon={<Minus size={18} color={colors.foreground} />} disabled={value <= min} onPress={() => onChange(value - 1)} />
        <Text style={[TYPE.sectionTitle, { color: colors.foreground, minWidth: 28, textAlign: "center" }]} accessibilityLabel={`${label}: ${value}`}>
          {value}
        </Text>
        <IconButton label={`More ${label.toLowerCase()}`} icon={<Plus size={18} color={colors.foreground} />} disabled={value >= max} onPress={() => onChange(value + 1)} />
      </View>
    </Field>
  );
}

export function BusForm({ open, bus, onClose, onDone }: { open: boolean; bus: Bus | null; onClose: () => void; onDone: (msg: string, tone?: "success" | "danger") => void }) {
  const { colors } = useTheme();
  const [f, setF] = useState<Form>({ busNumber: "", registrationNo: "", model: "", status: "ACTIVE", gpsDeviceId: "" });
  const [map, setMap] = useState<SeatMap>(() => templateSeatMap({ capacity: 41, seatLayout: "2x2", totalRows: 10 }));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setError(null);
    if (bus) {
      setF({ busNumber: String(bus.busNumber), registrationNo: bus.registrationNo || "", model: bus.model || "", status: bus.status || "ACTIVE", gpsDeviceId: bus.gpsDeviceId || "" });
      setMap(bus.seatMap ?? templateSeatMap(bus));
    } else {
      setF({ busNumber: "", registrationNo: "", model: "", status: "ACTIVE", gpsDeviceId: "" });
      setMap(templateSeatMap({ capacity: 41, seatLayout: "2x2", totalRows: 10 }));
    }
    // Only when the form opens: a background refetch must not wipe what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bus?.id]);
  const save = useAction(
    async () => {
      const seats = seatsFromMap(map).length;
      const payload = {
        busNumber: Number(f.busNumber),
        registrationNo: f.registrationNo.trim(),
        model: f.model.trim() || null,
        status: f.status,
        gpsDeviceId: f.gpsDeviceId.trim(),
        capacity: seats,
        seatLayout: map.layout,
        totalRows: map.rows,
      };
      let id = bus?.id;
      if (bus) await api.patch("/api/transport-admin/buses", payload, { query: { id: bus.id } });
      else id = Number((await api.post<{ id: number }>("/api/transport-admin/buses", payload)).id);
      try {
        const r = await api.put<{ seats: number; freed?: number }>(`/api/transport-admin/buses/${id}/seat-map`, { seatMap: map });
        return { ok: true as const, number: payload.busNumber, seats: r.seats ?? seats, freed: r.freed || 0 };
      } catch (e) {
        return { ok: false as const, number: payload.busNumber, error: errorText(e, "try again") };
      }
    },
    { invalidate: [taKeys.fleetPlan, taKeys.latestTap], clientState: true }
  );
  const submit = () => {
    const n = Number(f.busNumber);
    if (!Number.isInteger(n) || n < 1 || n > 9999) return setError("Enter a bus number from 1 to 9999.");
    if (f.registrationNo.trim().length < 2) return setError("Enter the registration number.");
    if (!f.gpsDeviceId.trim()) return setError("Enter the GPS device IMEI or ID.");
    if (seatsFromMap(map).length === 0) return setError("The bus needs at least one seat.");
    setError(null);
    save.mutate(undefined, {
      onSuccess: (r) => {
        onClose();
        if (r.ok) onDone(`Bus ${r.number}: ${r.seats} seats saved.${r.freed ? ` ${r.freed} rider${r.freed === 1 ? "" : "s"} on removed seats will get a new seat.` : ""}`);
        else onDone(`Bus ${r.number} saved, but not its seat map: ${r.error}`, "danger");
      },
      onError: (e) => setError(errorText(e)),
    });
  };
  const { left, right } = parseSeatLayout(map.layout);
  const count = seatsFromMap(map).length;
  const change = (patch: Partial<SeatMap>) => setMap((m) => patchSeatMap(m, patch));
  return (
    <FormSheet open={open} title={bus ? `Edit Bus ${bus.busNumber}` : "Add bus"} onClose={onClose} primaryLabel={bus ? "Save bus" : "Add bus"} onPrimary={submit} primaryLoading={save.isPending}>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Field label="Bus number">
        <Input value={f.busNumber} onChangeText={(t) => setF({ ...f, busNumber: t.replace(/[^0-9]/g, "") })} keyboardType="number-pad" placeholder="12" maxLength={4} />
      </Field>
      <Field label="Registration number">
        <Input value={f.registrationNo} onChangeText={(registrationNo) => setF({ ...f, registrationNo })} autoCapitalize="characters" placeholder="UK-04-AB-1234" />
      </Field>
      <Field label="GPS device IMEI / ID">
        <Input value={f.gpsDeviceId} onChangeText={(gpsDeviceId) => setF({ ...f, gpsDeviceId })} autoCapitalize="none" autoCorrect={false} />
      </Field>
      <Field label="Model / make">
        <Input value={f.model} onChangeText={(model) => setF({ ...f, model })} placeholder="Tata Starbus 41-seater" />
      </Field>
      <Field label="Status">
        <Segmented
          value={f.status === "MAINTENANCE" || f.status === "DECOMMISSIONED" || f.status === "INACTIVE" ? f.status : "ACTIVE"}
          onChange={(status) => setF({ ...f, status })}
          options={[
            { value: "ACTIVE", label: "Active" },
            { value: "MAINTENANCE", label: "Workshop" },
            { value: "DECOMMISSIONED", label: "Retired" },
          ]}
        />
      </Field>
      <View style={{ gap: 10 }}>
        <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>Seat map</Text>
        <Chips label="Seat layout presets" value={map.layout} onChange={(layout) => change({ layout })} options={PRESETS.map((p) => ({ value: p.layout, label: p.label }))} />
        <Row wrap>
          <Stepper label="Rows" value={map.rows} min={1} max={20} onChange={(rows) => change({ rows })} />
          <Stepper label="Left seats" value={left} min={1} max={4} onChange={(l) => change({ layout: `${l}x${right}` })} />
          <Stepper label="Right seats" value={right} min={1} max={4} onChange={(r) => change({ layout: `${left}x${r}` })} />
        </Row>
        <ToggleRow label="Back bench" description="One seat “M” across the aisle in the last row." value={map.backBench} disabled={map.rows < 2} onChange={(backBench) => change({ backBench })} />
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
          Tap a seat to remove it where the bus has none (door, driver, wheel arch). Tap again to bring it back.
          {bus?.teacherSeatsCount ? ` The first ${bus.teacherSeatsCount} seats (cap icon) are kept for teachers.` : ""}
        </Text>
        <SeatGrid
          map={map}
          teacherSeats={bus?.teacherSeatsCount || 0}
          label={`${bus ? `Bus ${bus.busNumber}` : "New bus"} seats, front row first`}
          onToggle={(code) => setMap((m) => ({ ...m, removed: m.removed.includes(code) ? m.removed.filter((s) => s !== code) : [...m.removed, code] }))}
        />
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Total seats: {count}</Text>
      </View>
    </FormSheet>
  );
}
