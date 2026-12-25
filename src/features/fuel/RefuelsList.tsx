/**
 * Transport admin Fuel → "Refuels": the fuel bill log (GET /api/transport-admin/fuel/bills), read only in the app.
 * Each row: bus, time, pump or place, litres, ₹, ₹/L, odometer, km since last, km/L, who, flag chips, Reviewed.
 * Review, photos, pumps and expenses are on the website for now.
 */
import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { Camera, Fuel, TriangleAlert } from "lucide-react-native";
import { Badge, Button, Card, EmptyState, QueryState } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { ToggleRow } from "@/features/transport-admin/components/controls";
import { formatDateTime } from "@/features/transport-admin/lib/format";
import { useFuelBills } from "./api";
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

export function RefuelsList({ onAdd }: { onAdd: () => void }) {
  const { colors } = useTheme();
  const [flagged, setFlagged] = useState(false);
  const q = useFuelBills({ flagged });
  return (
    <>
      <Button label="Add fuel bill" icon={<Camera size={16} color={colors.primaryForeground} />} onPress={onAdd} />
      <ToggleRow label="Flagged only" value={flagged} onChange={setFlagged} />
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
        {(d) => (
          <>
            {d.items.map((b) => {
              const chips = flagLabels(b.flags);
              const where = b.pumpName || b.placeName;
              return (
                <Card key={b.id}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{`Bus ${b.busNumber}`}</Text>
                    {b.pumpName ? <Badge tone="green">Approved pump</Badge> : null}
                    <View style={{ flex: 1 }} />
                    {b.reviewed ? <Badge tone="green">Reviewed</Badge> : <Badge tone="amber">To review</Badge>}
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
                </Card>
              );
            })}
          </>
        )}
      </QueryState>
    </>
  );
}
