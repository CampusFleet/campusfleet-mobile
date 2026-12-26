/**
 * "Add fuel bill" (platform docs/FUEL_BILLS.md), shared by the driver (/driver/fuel-bill), the transport admin
 * (/transport-admin/fuel-bill) and the transport manager (/transport-manager/fuel-bill).
 * Step 1: live photo only (`BillCamera`: rear camera, JPEG ≤ 2 MB, location at the shutter). Step 2: "Litres",
 * "Amount (₹)", "Odometer (km)" (pre-filled from bill-context `odometerKm`, required when it is null), note, live
 * "₹/L" preview, "Save bill". Saved: "Bill saved · ₹9,120 for 96 L (₹95.00/L)", the location line and the flag
 * chips. Refusals show their message; photo/place refusals offer "Retake photo".
 * Driver: only today's bus from GET /api/crew/duty (no picker). Transport admin: picker of the campus buses
 * (GET /api/client-state). Transport manager (/transport-manager/fuel-bill): the same picker over
 * GET /api/transport-manager/buses (`CampusBusFuelBill`, used by transport-manager/screens/FuelScreens).
 */
import { useMemo, useState } from "react";
import { Image, Linking, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import type { UseQueryResult } from "@tanstack/react-query";
import { BusFront, Camera, Fuel, TriangleAlert } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useDuty } from "@/features/crew/api";
import { useClientState } from "@/features/transport-admin/api";
import { OptionPicker } from "@/features/transport-admin/components/controls";
import { ensureLocationPermission, useBillContext, useSaveFuelBill } from "./api";
import { BillCamera } from "./BillCamera";
import {
  FUEL_BILL_COPY,
  flagLabels,
  fuelBillBody,
  locationLine,
  needsRetake,
  photoTooOld,
  pricePreview,
  refusalText,
  savedText,
  validateBillForm,
  type BillFormErrors,
  type BillFormInput,
  type CapturedBill,
} from "./logic";
import type { BillContext, SavedBill } from "./schemas";

type BusRef = { id: number | string; busNumber: number | string };

/** Driver: the bus of today's duty (current run, else the first run of the day). */
export function DriverFuelBillScreen() {
  const { colors } = useTheme();
  const duty = useDuty({ pollMs: 60_000 });
  return (
    <Screen onRefresh={() => duty.refetch()}>
      <QueryState query={duty}>
        {(d) => {
          const bus = d.trip?.bus ?? d.trips[0]?.bus ?? null;
          if (!bus) {
            return (
              <Card>
                <EmptyState
                  icon={<BusFront size={22} color={colors.mutedForeground} />}
                  title="No bus today"
                  description="You can add a fuel bill only for the bus you drive today. Call the transport office if this is wrong."
                />
              </Card>
            );
          }
          return <FuelBillFlow key={String(bus.id)} bus={{ id: bus.id, busNumber: bus.busNumber }} />;
        }}
      </QueryState>
    </Screen>
  );
}

/** Transport admin: any bus of the campus (`?busId=` preselects one). */
export function AdminFuelBillScreen() {
  const cs = useClientState();
  return <CampusBusFuelBill query={cs} buses={cs.data?.buses ?? []} />;
}

export type CampusBus = { id: number | string; busNumber: number | string; registrationNo?: string | null; status?: string | null };

/** Numeric bus number first ("Bus 2" before "Bus 10"), then text. */
function busOrder(a: CampusBus, b: CampusBus): number {
  const na = Number(a.busNumber);
  const nb = Number(b.busNumber);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return String(a.busNumber).localeCompare(String(b.busNumber), "en", { numeric: true });
}

/**
 * Bus picker of the caller's campus + `FuelBillFlow` (`?busId=` preselects one). Retired buses are hidden.
 * Transport admin: buses from GET /api/client-state. Transport manager: GET /api/transport-manager/buses.
 */
export function CampusBusFuelBill({ query, buses: all }: { query: UseQueryResult<unknown>; buses: readonly CampusBus[] }) {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ busId?: string }>();
  const [picked, setPicked] = useState<string>(typeof params.busId === "string" ? params.busId : "");
  const buses = useMemo(() => all.filter((b) => String(b.status ?? "").toUpperCase() !== "RETIRED").sort(busOrder), [all]);
  const bus = buses.find((b) => String(b.id) === picked) ?? null;
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryState query={query}>
        {() => (
          <>
            <OptionPicker
              label="Bus"
              value={picked}
              onChange={setPicked}
              placeholder="Choose a bus"
              searchable={buses.length > 8}
              emptyText="No buses on your campus yet."
              options={buses.map((b) => ({ value: String(b.id), label: `Bus ${b.busNumber}`, hint: b.registrationNo || undefined }))}
            />
            {bus ? <FuelBillFlow key={String(bus.id)} bus={{ id: bus.id, busNumber: bus.busNumber }} /> : <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Choose the bus that was refuelled.</Text>}
          </>
        )}
      </QueryState>
    </Screen>
  );
}

const EMPTY_FORM: BillFormInput = { litres: "", amount: "", odometer: "", note: "" };

type Refusal = { code: string | null; text: string; settings?: boolean };

export function FuelBillFlow({ bus }: { bus: BusRef }) {
  const ctx = useBillContext(bus.id);
  return <QueryState query={ctx}>{(c) => <BillSteps bus={bus} ctx={c} />}</QueryState>;
}

function BillSteps({ bus, ctx }: { bus: BusRef; ctx: BillContext }) {
  const { colors } = useTheme();
  const save = useSaveFuelBill();
  const [camera, setCamera] = useState(false);
  const [photo, setPhoto] = useState<CapturedBill | null>(null);
  const [form, setForm] = useState<BillFormInput>(EMPTY_FORM);
  const [odoTouched, setOdoTouched] = useState(false);
  const [errors, setErrors] = useState<BillFormErrors>({});
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [saved, setSaved] = useState<{ bill: SavedBill; litres: number; amountRupees: number } | null>(null);

  const busNumber = ctx.bus.busNumber;
  const odometerRequired = ctx.odometerKm == null;
  const odometer = odoTouched ? form.odometer : ctx.odometerKm != null ? String(ctx.odometerKm) : "";
  const preview = pricePreview(form.amount, form.litres);
  const set = (k: keyof BillFormInput) => (t: string) => {
    if (k === "odometer") setOdoTouched(true);
    setForm((f) => ({ ...f, [k]: k === "note" ? t : t.replace(/[^0-9.,]/g, "") }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const openCamera = async () => {
    setRefusal(null);
    const perm = await ensureLocationPermission();
    if (!perm.granted) return setRefusal({ code: "LOCATION_NEEDED", text: refusalText("LOCATION_NEEDED"), settings: !perm.canAskAgain });
    setCamera(true);
  };

  const onCaptured = (p: CapturedBill) => {
    setCamera(false);
    setPhoto(p);
    setRefusal(null);
  };

  const submit = async () => {
    if (!photo) return;
    const v = validateBillForm({ ...form, odometer }, { odometerRequired });
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    if (photoTooOld(photo.capturedAt)) return setRefusal({ code: "STALE_PHOTO", text: refusalText("STALE_PHOTO") });
    setRefusal(null);
    try {
      const r = await save.mutateAsync(fuelBillBody(bus.id, photo, v.values));
      if (r.ok) setSaved({ bill: r.bill, litres: v.values.litres, amountRupees: v.values.amountRupees });
      else setRefusal({ code: r.code, text: refusalText(r.code, r.message) });
    } catch (e) {
      setRefusal({ code: null, text: e instanceof Error ? e.message : "Could not save the bill. Try again." });
    }
  };

  const reset = () => {
    setPhoto(null);
    setForm(EMPTY_FORM);
    setOdoTouched(false);
    setErrors({});
    setRefusal(null);
    setSaved(null);
  };

  if (saved) {
    const chips = flagLabels(saved.bill.flags);
    return (
      <Card>
        <Alert tone="success" title={savedText({ amountRupees: saved.amountRupees, litres: saved.litres, pricePerL: saved.bill.pricePerL })}>
          {locationLine({ busNumber: saved.bill.busNumber, pumpName: saved.bill.pumpName, placeName: saved.bill.placeName, distanceToBusM: saved.bill.distanceToBusM })}
        </Alert>
        {saved.bill.kmSinceLast != null ? (
          <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
            {`${saved.bill.kmSinceLast.toLocaleString("en-IN")} km since the last bill${saved.bill.kmplSinceLast != null ? ` · ${saved.bill.kmplSinceLast.toFixed(1)} km/L` : ""}`}
          </Text>
        ) : null}
        {chips.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} accessibilityLabel={`Warnings: ${chips.join(", ")}`}>
            {chips.map((c) => (
              <Badge key={c} tone="amber" icon={<TriangleAlert size={12} color={colors.warning} />}>
                {c}
              </Badge>
            ))}
          </View>
        ) : null}
        <Button variant="secondary" label={FUEL_BILL_COPY.addAnother} onPress={reset} />
      </Card>
    );
  }

  return (
    <>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Fuel size={20} color={colors.primary} />
          <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]} accessibilityRole="header">{`Bus ${busNumber}`}</Text>
        </View>
        {!photo ? (
          <>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{FUEL_BILL_COPY.liveOnly}</Text>
            <Button size="lg" block label={FUEL_BILL_COPY.cameraTitle} icon={<Camera size={20} color={colors.primaryForeground} />} onPress={() => void openCamera()} />
          </>
        ) : (
          <>
            <Image source={{ uri: photo.uri }} resizeMode="contain" accessibilityLabel="Fuel bill photo" style={{ width: "100%", height: 200, borderRadius: 12, backgroundColor: colors.subtle }} />
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{`Location saved (±${photo.fix.accuracyM} m). ${FUEL_BILL_COPY.saveSoon}`}</Text>
            <Button variant="secondary" label={FUEL_BILL_COPY.retake} icon={<Camera size={16} color={colors.foreground} />} onPress={() => void openCamera()} />
          </>
        )}
      </Card>
      {refusal ? (
        <View style={{ gap: 8 }}>
          <Alert tone="danger">{refusal.text}</Alert>
          {refusal.settings ? <Button variant="secondary" label="Open settings" onPress={() => void Linking.openSettings()} /> : null}
          {photo && needsRetake(refusal.code) ? <Button label={FUEL_BILL_COPY.retake} icon={<Camera size={16} color={colors.primaryForeground} />} onPress={() => void openCamera()} /> : null}
        </View>
      ) : null}
      {photo ? (
        <Card>
          <Field label={FUEL_BILL_COPY.litres} error={errors.litres}>
            <Input value={form.litres} onChangeText={set("litres")} keyboardType="decimal-pad" placeholder="e.g. 96" accessibilityLabel={FUEL_BILL_COPY.litres} />
          </Field>
          <Field label={FUEL_BILL_COPY.amount} error={errors.amount}>
            <Input value={form.amount} onChangeText={set("amount")} keyboardType="decimal-pad" placeholder="e.g. 9120" accessibilityLabel={FUEL_BILL_COPY.amount} />
          </Field>
          {preview ? (
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} accessibilityLabel={`Price per litre ${preview}`}>
              {preview}
            </Text>
          ) : null}
          <Field label={FUEL_BILL_COPY.odometer} error={errors.odometer} hint={odometerRequired ? FUEL_BILL_COPY.odometerNeeded : FUEL_BILL_COPY.odometerFromRecorder}>
            <Input value={odometer} onChangeText={set("odometer")} keyboardType="number-pad" placeholder="e.g. 48210" accessibilityLabel={FUEL_BILL_COPY.odometer} />
          </Field>
          <Field label={FUEL_BILL_COPY.note} error={errors.note}>
            <Input value={form.note} onChangeText={set("note")} maxLength={500} multiline style={{ minHeight: 64, textAlignVertical: "top" }} accessibilityLabel={FUEL_BILL_COPY.note} />
          </Field>
          <Button size="lg" block label={FUEL_BILL_COPY.save} loading={save.isPending} onPress={() => void submit()} />
        </Card>
      ) : null}
      <BillCamera open={camera} onClose={() => setCamera(false)} onCaptured={onCaptured} />
    </>
  );
}
