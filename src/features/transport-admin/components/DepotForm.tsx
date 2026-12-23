/**
 * Add / edit / delete a rest depot (where a route's buses sleep), like the web studio's depot manager:
 * POST / PATCH / DELETE /api/rest-zones. The place is set on a simple map (tap or drag the pin).
 */
import { useEffect, useState } from "react";
import { Alert as RNAlert } from "react-native";
import { api } from "@/api/client";
import { Alert, Button, Field, Input } from "@/components/ui";
import { taKeys, useAction } from "../api";
import type { Campus, RestZone } from "../types";
import { errorText } from "./controls";
import { FormSheet } from "./FormSheet";
import { PinField } from "./PinField";
import type { LatLng } from "./pin-picker-shared";

export function DepotForm({
  open,
  depot,
  campus,
  near,
  onClose,
  onSaved,
}: {
  open: boolean;
  depot: RestZone | null;
  campus: Campus | null;
  /** Where a new depot's pin starts (e.g. the route's first stop). */
  near?: LatLng | null;
  onClose: () => void;
  onSaved: (msg: string, saved?: RestZone | null) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [landmark, setLandmark] = useState("");
  const [capacity, setCapacity] = useState("");
  const [pos, setPos] = useState<LatLng | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setError(null);
    setName(depot?.name || "");
    setCode(depot?.code || "");
    setLandmark(depot?.landmark || "");
    setCapacity(depot?.fleetCapacity != null ? String(depot.fleetCapacity) : "");
    setPos(depot ? { latitude: depot.latitude, longitude: depot.longitude } : near ?? (campus ? { latitude: campus.latitude, longitude: campus.longitude } : null));
    // Reset only when the sheet opens or another depot is picked (near / campus are new objects each render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, depot?.id]);
  const writes = { invalidate: [taKeys.restZones, taKeys.fleetAreas], clientState: true };
  const save = useAction((body: Record<string, unknown>) => (depot ? api.patch<{ restZone: RestZone }>("/api/rest-zones", { id: depot.id, ...body }) : api.post<{ restZone: RestZone }>("/api/rest-zones", body)), writes);
  const remove = useAction(() => api.delete("/api/rest-zones", { query: { id: depot?.id } }), writes);
  const submit = () => {
    if (name.trim().length < 2 || !code.trim()) return setError("Enter a depot name and code.");
    if (!pos) return setError("Place the depot on the map.");
    const cap = capacity.trim() ? Number(capacity) : undefined;
    if (cap !== undefined && (!Number.isInteger(cap) || cap < 0)) return setError("Enter how many buses fit as a whole number.");
    setError(null);
    save.mutate(
      { name: name.trim(), code: code.trim().toUpperCase(), latitude: pos.latitude, longitude: pos.longitude, landmark: landmark.trim() || undefined, ...(cap !== undefined ? { fleetCapacity: cap } : {}), campusId: campus?.id ?? null },
      {
        onSuccess: (d) => {
          onClose();
          onSaved(depot ? "Depot saved." : "Depot added.", d?.restZone ?? null);
        },
        onError: (e) => setError(errorText(e, "Could not save the depot.")),
      }
    );
  };
  return (
    <FormSheet
      open={open}
      title={depot ? `Edit ${depot.name}` : "Add depot"}
      onClose={onClose}
      primaryLabel={depot ? "Save depot" : "Add depot"}
      onPrimary={submit}
      primaryLoading={save.isPending}
      footer={
        depot ? (
          <Button
            variant="danger"
            label="Delete depot"
            loading={remove.isPending}
            onPress={() =>
              RNAlert.alert(`Delete ${depot.name}?`, "The depot is removed permanently. Routes that sleep here lose their depot.", [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Delete depot",
                  style: "destructive",
                  onPress: () =>
                    remove.mutate(undefined, {
                      onSuccess: () => {
                        onClose();
                        onSaved("Depot deleted.", null);
                      },
                      onError: (e) => setError(errorText(e, "Could not delete the depot.")),
                    }),
                },
              ])
            }
          />
        ) : undefined
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Field label="Depot name">
        <Input value={name} onChangeText={setName} placeholder="Haldwani depot" />
      </Field>
      <Field label="Code">
        <Input value={code} onChangeText={setCode} autoCapitalize="characters" placeholder="HLD" />
      </Field>
      <Field label="Landmark (optional)">
        <Input value={landmark} onChangeText={setLandmark} />
      </Field>
      <Field label="Buses that fit (optional)">
        <Input value={capacity} onChangeText={(t) => setCapacity(t.replace(/[^0-9]/g, ""))} keyboardType="number-pad" />
      </Field>
      <PinField
        value={pos}
        onChange={setPos}
        onError={setError}
        reference={campus ? { latitude: campus.latitude, longitude: campus.longitude, label: campus.name } : null}
      />
    </FormSheet>
  );
}
