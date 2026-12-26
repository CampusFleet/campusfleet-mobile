/**
 * Fuel → "Refuels": the fuel bill log, read only in the app.
 * Transport admin (default): GET /api/transport-admin/fuel/bills; each row shows a Reviewed / To review badge.
 * Transport manager: `listPath` = GET /api/transport-manager/fuel/bills, `showReview={false}` (managers do not
 * review), `photos` adds "Show bill photo" (GET <listPath>/<id>/photo with the Bearer token) and `focusBill`
 * (from `?bill=<id>`, a fuel bill push) puts that bill first, highlighted, with its photo open.
 * Each row: bus, time, pump or place, litres, ₹, ₹/L, odometer, km since last, km/L, who, flag chips.
 * Admin review, pumps and expenses are on the website for now.
 */
import { useEffect, useMemo, useState } from "react";
import { Image, Linking, Text, View } from "react-native";
import { Camera, Fuel, TriangleAlert } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, QueryState } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { loadStoredSession } from "@/lib/auth";
import { API_BASE_URL } from "@/lib/config";
import { useTheme } from "@/lib/theme-context";
import { ToggleRow } from "@/features/transport-admin/components/controls";
import { formatDateTime } from "@/features/transport-admin/lib/format";
import { ADMIN_BILLS_PATH, billPhotoPath, useFuelBills } from "./api";
import { flagLabels, litresText, pricePerLitreText, rupeesText } from "./logic";
import type { FuelBillItem } from "./schemas";

/** Facts line of one bill: "96 L · ₹9,120 · ₹95.00/L · 48,210 km · 410 km since last · 4.3 km/L". */
export function billFacts(b: FuelBillItem): string {
  return [
    litresText(b.litres),
    rupeesText(b.amountRupees),
    b.pricePerL != null ? pricePerLitreText(b.pricePerL) : null,
    b.odometerKm != null ? `${b.odometerKm.toLocaleString("en-IN")} km` : null,
    b.kmSinceLast != null ? `${b.kmSinceLast.toLocaleString("en-IN")} km since last` : null,
    b.kmplSinceLast != null ? `${b.kmplSinceLast.toFixed(1)} km/L` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface RefuelsListProps {
  onAdd: () => void;
  /** List endpoint; the photo route is `<listPath>/<id>/photo`. */
  listPath?: string;
  /** Reviewed / To review badge (transport admin). */
  showReview?: boolean;
  /** "Show bill photo" on each bill. */
  photos?: boolean;
  /** Bill id from `?bill=` (push): shown first, highlighted, photo open. */
  focusBill?: string | null;
}

export function RefuelsList({ onAdd, listPath = ADMIN_BILLS_PATH, showReview = true, photos = false, focusBill = null }: RefuelsListProps) {
  const { colors } = useTheme();
  const [flagged, setFlagged] = useState(false);
  const q = useFuelBills({ flagged }, listPath);
  // Photos the user opened or closed by hand; the focused bill starts open.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const photoShown = (id: string) => (id === focusBill) !== toggled.has(id);
  const togglePhoto = (id: string) =>
    setToggled((t) => {
      const n = new Set(t);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const items = useMemo(() => {
    const list = q.data?.items ?? [];
    const i = focusBill ? list.findIndex((b) => b.id === focusBill) : -1;
    return i > 0 ? [list[i], ...list.slice(0, i), ...list.slice(i + 1)] : list;
  }, [q.data, focusBill]);
  const missing = Boolean(focusBill && q.data && !q.data.items.some((b) => b.id === focusBill));
  return (
    <>
      <Button label="Add fuel bill" icon={<Camera size={16} color={colors.primaryForeground} />} onPress={onAdd} />
      <ToggleRow label="Flagged only" value={flagged} onChange={setFlagged} />
      {missing ? <Alert tone="info">That fuel bill is not in this list. Switch off “Flagged only” or pull to refresh.</Alert> : null}
      <QueryState
        query={q}
        empty={(d) =>
          d.items.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Fuel size={22} color={colors.mutedForeground} />}
                title={flagged ? "No flagged bills" : "No fuel bills yet"}
                description="Drivers and transport admins add the pump bill with a live photo next to the bus."
              />
            </Card>
          ) : null
        }
      >
        {() => (
          <>
            {items.map((b) => {
              const chips = flagLabels(b.flags);
              const where = b.pumpName || b.placeName;
              const focused = b.id === focusBill;
              return (
                <Card key={b.id} style={focused ? { borderColor: colors.primary, borderWidth: 2 } : undefined}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{`Bus ${b.busNumber}`}</Text>
                    {b.pumpName ? <Badge tone="green">Approved pump</Badge> : null}
                    <View style={{ flex: 1 }} />
                    {focused ? <Badge tone="blue">From the alert</Badge> : null}
                    {showReview ? b.reviewed ? <Badge tone="green">Reviewed</Badge> : <Badge tone="amber">To review</Badge> : null}
                  </View>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                    {[formatDateTime(b.at), where, b.capturedBy?.name ? `by ${b.capturedBy.name}` : null].filter(Boolean).join(" · ")}
                  </Text>
                  <Text style={[TYPE.body, { color: colors.foreground }]}>{billFacts(b)}</Text>
                  {b.sensorLitres != null ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{`Sensor saw ${litresText(b.sensorLitres)}`}</Text> : null}
                  {chips.length ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} accessibilityLabel={`Warnings: ${chips.join(", ")}`}>
                      {chips.map((c) => (
                        <Badge key={c} tone="amber" icon={<TriangleAlert size={12} color={colors.warning} />}>
                          {c}
                        </Badge>
                      ))}
                    </View>
                  ) : null}
                  {b.latitude != null && b.longitude != null ? (
                    <Button variant="ghost" label="Open the place on a map" onPress={() => void Linking.openURL(`https://www.google.com/maps?q=${b.latitude},${b.longitude}`)} />
                  ) : null}
                  {photos ? (
                    <>
                      <Button
                        variant="ghost"
                        label={photoShown(b.id) ? "Hide bill photo" : "Show bill photo"}
                        icon={<Camera size={16} color={colors.primary} />}
                        onPress={() => togglePhoto(b.id)}
                      />
                      {photoShown(b.id) ? <BillPhoto path={billPhotoPath(listPath, b.id)} /> : null}
                    </>
                  ) : null}
                </Card>
              );
            })}
          </>
        )}
      </QueryState>
    </>
  );
}

function useToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    void loadStoredSession().then((s) => on && setToken(s?.accessToken ?? null));
    return () => {
      on = false;
    };
  }, []);
  return token;
}

/** The bill photo, loaded from the API with the session's Bearer token (private, no public link). */
function BillPhoto({ path }: { path: string }) {
  const { colors } = useTheme();
  const token = useToken();
  const [failed, setFailed] = useState(false);
  if (failed) return <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Could not load the bill photo.</Text>;
  if (!token) return null;
  return (
    <Image
      source={{ uri: `${API_BASE_URL}${path}`, headers: { Authorization: `Bearer ${token}` } }}
      onError={() => setFailed(true)}
      resizeMode="contain"
      accessibilityLabel="Fuel bill photo"
      style={{ width: "100%", height: 260, borderRadius: 12, backgroundColor: colors.subtle }}
    />
  );
}
