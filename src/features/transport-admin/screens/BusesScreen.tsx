/**
 * Bus fleet (web /transport-admin/buses, TransportAdminBusesView): search buses; add, edit (with seat map),
 * delete or retire; put a bus on a route; set what each camera does. Bus cards have no QR (door and seat codes are
 * retired, platform docs/BOARDING_LAYERS.md).
 */
import { useMemo, useState } from "react";
import { Alert as RNAlert, Text, View } from "react-native";
import { BusFront, MapPin, Pencil, Plus, Trash2, Video } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, IconButton, QueryState, Screen } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction, useClientState } from "../api";
import { BusCamerasSheet } from "../components/BusCamerasSheet";
import { BusForm } from "../components/BusForm";
import { errorText, KeyValue, OptionPicker, SearchField, useFlash, usePaged } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import type { Bus } from "../types";

const statusTone = (s: string): "green" | "amber" | "neutral" => (s === "ACTIVE" ? "green" : s === "MAINTENANCE" ? "amber" : "neutral");
const statusLabel = (s: string) => (s === "ACTIVE" ? "Active" : s === "MAINTENANCE" ? "In workshop" : s === "DECOMMISSIONED" || s === "INACTIVE" ? "Retired" : s);

export function BusesScreen() {
  const { colors } = useTheme();
  const cs = useClientState();
  const [flash, show] = useFlash();
  const [q, setQ] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Bus | null>(null);
  const [allocating, setAllocating] = useState<Bus | null>(null);
  const [routeId, setRouteId] = useState("");
  const [camBus, setCamBus] = useState<Bus | null>(null);
  const writes = { invalidate: [taKeys.fleetPlan, taKeys.demand], clientState: true };
  const remove = useAction((b: Bus) => api.delete<{ retired?: boolean; deleted?: boolean }>("/api/transport-admin/buses", { query: { id: b.id } }), writes);
  const allocate = useAction((v: { bus: Bus; routeId: string }) => api.patch("/api/transport-admin/buses", { currentRouteId: v.routeId }, { query: { id: v.bus.id } }), writes);

  const buses = cs.data?.buses || [];
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return buses
      .filter((b) => !s || `${b.busNumber} ${b.registrationNo} ${b.model}`.toLowerCase().includes(s))
      .sort((a, b) => a.busNumber - b.busNumber);
  }, [buses, q]);
  const paged = usePaged(shown, 30);
  const routeName = (id?: string | null) => (id ? cs.data?.routes.find((r) => r.id === id)?.name ?? "Route not found" : null);

  const askDelete = (b: Bus) =>
    RNAlert.alert(`Delete Bus ${b.busNumber}?`, "A bus with past runs is retired instead, so its history stays. A bus with runs today or later cannot be deleted.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete bus",
        style: "destructive",
        onPress: () =>
          remove.mutate(b, {
            onSuccess: (d) => show(d?.retired ? `Bus ${b.busNumber} has past runs, so it was retired.` : `Bus ${b.busNumber} deleted.`),
            onError: (e) => show(errorText(e), "danger"),
          }),
      },
    ]);

  return (
    <Screen onRefresh={() => cs.refetch()}>
      {flash}
      <Button label="Add bus" icon={<Plus size={18} color={colors.primaryForeground} />} onPress={() => (setEditing(null), setFormOpen(true))} />
      <SearchField value={q} onChange={setQ} placeholder="Bus number, registration, model" label="Search buses" />
      <QueryState query={cs}>
        {() =>
          buses.length === 0 ? (
            <Card>
              <EmptyState icon={<BusFront size={22} color={colors.mutedForeground} />} title="No buses yet" description="Add your buses so you can put them on routes and shifts." />
            </Card>
          ) : (
            <>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]} accessibilityLiveRegion="polite">
                Showing {shown.length} of {buses.length} buses
              </Text>
              {shown.length === 0 ? (
                <Card>
                  <EmptyState icon={<BusFront size={22} color={colors.mutedForeground} />} title="No buses match" description="Try a bus number, registration number or model." />
                </Card>
              ) : null}
              {paged.items.map((b) => (
                <Card key={b.id}>
                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>Bus {b.busNumber}</Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{b.registrationNo || "Registration not set"}</Text>
                    </View>
                    <Badge tone={statusTone(b.status)}>{statusLabel(b.status)}</Badge>
                  </View>
                  <KeyValue
                    rows={[
                      ["Model", b.model || "Not set"],
                      ["Seats", `${b.capacity}${b.seatLayout && b.seatLayout !== "NONE" ? ` · ${b.seatLayout}` : ""}${b.totalRows ? ` · ${b.totalRows} rows` : ""}`],
                      ["GPS device", b.gpsDeviceId || "Not set"],
                      ["Route", routeName(b.currentRouteId) || "Not on a route"],
                    ]}
                  />
                  <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                    <Button
                      style={{ flexGrow: 1 }}
                      variant="secondary"
                      label="Route"
                      icon={<MapPin size={16} color={colors.foreground} />}
                      onPress={() => {
                        setRouteId(b.currentRouteId || "");
                        setAllocating(b);
                      }}
                    />
                    <IconButton label={`Cameras of Bus ${b.busNumber}`} icon={<Video size={18} color={colors.foreground} />} onPress={() => setCamBus(b)} />
                    <IconButton label={`Edit Bus ${b.busNumber}`} icon={<Pencil size={18} color={colors.foreground} />} onPress={() => (setEditing(b), setFormOpen(true))} />
                    <IconButton label={`Delete Bus ${b.busNumber}`} icon={<Trash2 size={18} color={colors.danger} />} onPress={() => askDelete(b)} />
                  </View>
                </Card>
              ))}
              {paged.more}
            </>
          )
        }
      </QueryState>

      <BusForm open={formOpen} bus={editing} onClose={() => setFormOpen(false)} onDone={show} />

      <FormSheet
        open={allocating != null}
        title={allocating ? `Bus ${allocating.busNumber}: route` : "Route"}
        onClose={() => setAllocating(null)}
        primaryLabel="Put on route"
        primaryDisabled={!routeId}
        primaryLoading={allocate.isPending}
        onPrimary={() =>
          allocating &&
          allocate.mutate(
            { bus: allocating, routeId },
            {
              onSuccess: () => {
                show(`Bus ${allocating.busNumber} is on ${routeName(routeId)}. Riders of the changed routes are told.`);
                setAllocating(null);
              },
              onError: (e) => show(errorText(e), "danger"),
            }
          )
        }
      >
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>The bus runs this route from its next run. To move several buses at once or replace a bus, use Setup → Bus routes board.</Text>
        <OptionPicker
          label="Route"
          value={routeId}
          onChange={setRouteId}
          placeholder="Choose a route"
          searchable
          options={(cs.data?.routes || []).filter((r) => r.routeKind !== "INTER_CAMPUS").map((r) => ({ value: r.id, label: r.name, hint: r.code || undefined }))}
        />
      </FormSheet>

      <BusCamerasSheet busId={camBus?.id ?? null} busLabel={camBus ? `Bus ${camBus.busNumber}` : ""} onClose={() => setCamBus(null)} onSaved={(m) => show(m)} />
    </Screen>
  );
}
