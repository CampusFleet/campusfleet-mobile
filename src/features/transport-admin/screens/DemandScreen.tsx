/** Passenger demand (web /transport-admin/demand): buses needed per route from registered riders (+10% peak). */
import { router } from "expo-router";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, BusFront } from "lucide-react-native";
import { api } from "@/api/client";
import { Badge, Button, Card, EmptyState, QueryState, Screen, Stat, WithInfo } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { taKeys } from "../api";
import { KeyValue } from "../components/controls";

interface RouteDemand {
  routeId: string;
  routeName: string;
  direction?: string;
  fleetStatus?: string;
  totalDistanceKm?: number | null;
  avgBusCapacity?: number | null;
  totalCommuterDemand: number;
  paidStudents?: number;
  recommendedBuses: number;
  assignedBusesCount: number;
  utilizationRate?: number;
  stops?: { stopId: string; stopName: string; registeredCount: number }[];
}
const STATUS: Record<string, { label: string; tone: "red" | "amber" | "green" | "neutral" }> = {
  UNDER_ALLOCATED: { label: "Needs more buses", tone: "red" },
  OVER_ALLOCATED: { label: "More buses than needed", tone: "amber" },
  OPTIMAL: { label: "Right size", tone: "green" },
};

export function DemandScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const q = useQuery({ queryKey: taKeys.demand, queryFn: async () => (await api.get<{ analytics: RouteDemand[] }>("/api/staff/route-analytics")).analytics || [] });
  return (
    <Screen onRefresh={() => q.refetch()}>
      <WithInfo label="Passenger demand" info={{ text: "Worked out from registered riders and stops, plus a 10% buffer for busy days." }}>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Buses needed per route.</Text>
      </WithInfo>
      <Button variant="secondary" label="Assign buses" icon={<BusFront size={16} color={colors.foreground} />} onPress={() => router.push(to("bus-routes"))} />
      <QueryState query={q}>
        {(rows) => {
          const riders = rows.reduce((n, r) => n + (r.totalCommuterDemand || 0), 0);
          const needed = rows.reduce((n, r) => n + (r.recommendedBuses || 0), 0);
          const assigned = rows.reduce((n, r) => n + (r.assignedBusesCount || 0), 0);
          const short = rows.filter((r) => r.fleetStatus === "UNDER_ALLOCATED").length;
          return (
            <>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Stat label="Riders" value={riders} />
                <Stat label="Buses needed" value={needed} tone="primary" />
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Stat label="Buses assigned" value={assigned} />
                <Stat label="Routes short" value={short} tone={short ? "danger" : "success"} />
              </View>
              {rows.length === 0 ? (
                <Card>
                  <EmptyState icon={<BarChart3 size={22} color={colors.mutedForeground} />} title="No route demand yet" description="Create routes and stops first, then riders' registrations show up here." />
                </Card>
              ) : (
                rows.map((r) => {
                  const st = STATUS[r.fleetStatus || ""] ?? { label: r.fleetStatus || "Not set", tone: "neutral" as const };
                  return (
                    <Card key={r.routeId}>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                        <Badge tone="blue">{r.direction === "HOME_TO_CAMPUS" ? "Incoming, to campus" : "Outgoing, from campus"}</Badge>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </View>
                      <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{r.routeName}</Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                        Distance: {r.totalDistanceKm ? `${r.totalDistanceKm} km` : "Not set"} · Average bus: {r.avgBusCapacity ? `${r.avgBusCapacity} seats` : "Not set"}
                      </Text>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <Stat label={`Demand (${r.paidStudents || 0} paid)`} value={r.totalCommuterDemand} />
                        <Stat label="Needed" value={r.recommendedBuses} tone="primary" />
                        <Stat label={`Assigned (${r.utilizationRate || 0}%)`} value={r.assignedBusesCount} />
                      </View>
                      {r.stops?.length ? <KeyValue rows={r.stops.map((s) => [s.stopName, `${s.registeredCount} students`])} /> : null}
                    </Card>
                  );
                })
              )}
            </>
          );
        }}
      </QueryState>
    </Screen>
  );
}
