/**
 * /engineer/cameras: buses of the engineer's campuses; tap one to set what each recorder camera does
 * (web: EngineerCamerasView + BusCamerasSheet). The bus list comes from Bus data sources (same campus scope).
 */
import { useMemo, useState } from "react";
import { router } from "expo-router";
import { Text, View } from "react-native";
import { BusFront, Camera } from "lucide-react-native";
import { Badge, Card, EmptyState, Input, ListRow, QueryState, Screen, Skeleton, WithInfo } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useDataSources } from "./api";
import { Lead } from "./components/kit";

export function CamerasScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const query = useDataSources();
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (query.data?.rows ?? []).filter((r) => !n || `bus ${r.busNumber} ${r.registrationNo ?? ""}`.toLowerCase().includes(n));
  }, [query.data, q]);

  return (
    <Screen onRefresh={() => query.refetch()}>
      <WithInfo
        label="Bus cameras"
        info={{ text: "Each recorder camera can do face attendance, head count or seat check. Seat check needs the seats marked on an empty-bus picture." }}
      >
        <Lead>What each recorder camera does.</Lead>
      </WithInfo>
      <Input value={q} onChangeText={setQ} placeholder="Find a bus" accessibilityLabel="Find a bus" autoCorrect={false} />
      <QueryState
        query={query}
        skeleton={<Skeleton lines={4} height={56} />}
        empty={(d) =>
          d.rows.length === 0 ? (
            <Card>
              <EmptyState
                icon={<BusFront size={22} color={colors.mutedForeground} />}
                title="No buses on your campus"
                description="Your campus is assigned when an administrator sets your role on Accounts and roles."
              />
            </Card>
          ) : null
        }
      >
        {() => (
          <View style={{ gap: SPACING.sm }}>
            {rows.length === 0 ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No bus matches. Try another bus number.</Text> : null}
            {rows.map((r) => (
              <ListRow
                key={r.busId}
                label={`Bus ${r.busNumber}`}
                hint={r.registrationNo || "Registration not set"}
                icon={<Camera size={18} color={colors.primary} />}
                right={
                  r.recorder ? (
                    <Badge tone={r.recorder.online ? "green" : "neutral"}>{r.recorder.online ? "Online" : r.recorder.online === false ? "Offline" : "Not checked"}</Badge>
                  ) : (
                    <Badge>No recorder</Badge>
                  )
                }
                accessibilityHint="Opens this bus's cameras"
                onPress={() => router.push(to(`cameras/${r.busId}`, { bus: String(r.busNumber) }))}
              />
            ))}
          </View>
        )}
      </QueryState>
    </Screen>
  );
}
