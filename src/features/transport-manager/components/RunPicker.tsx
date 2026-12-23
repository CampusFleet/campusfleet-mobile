/** Pick one of today's runs when a run screen opens without `?tripId=` (e.g. from a push link). */
import { router } from "expo-router";
import { BusFront } from "lucide-react-native";
import { Badge, Card, EmptyState, ListRow, QueryState, Skeleton } from "@/components/ui";
import { useTheme } from "@/lib/theme-context";
import { useFleetLive } from "../api";
import { busLabel, runStatusLabel, runStatusTone } from "../format";
import { Body } from "./kit";

export function RunPicker({ purpose }: { purpose: string }) {
  const { colors } = useTheme();
  const q = useFleetLive();
  return (
    <>
      <Body>{`Choose a run to open its ${purpose}.`}</Body>
      <QueryState
        query={q}
        skeleton={<Skeleton lines={4} height={56} />}
        empty={(runs) =>
          runs.length === 0 ? (
            <Card>
              <EmptyState icon={<BusFront size={22} color={colors.mutedForeground} />} title="No runs today" description="Today's trips appear here after the nightly rollover." />
            </Card>
          ) : null
        }
      >
        {(runs) =>
          [...runs]
            .sort((a, b) => (a.status === "IN_PROGRESS" ? -1 : 0) - (b.status === "IN_PROGRESS" ? -1 : 0))
            .map((r) => (
              <ListRow
                key={r.tripId}
                label={`${r.bus ? busLabel(r.bus.number) : "No bus"} · ${r.shift?.start ?? ""} ${r.shift?.name ?? ""}`.trim()}
                hint={r.routeName || "Route not set"}
                right={<Badge tone={runStatusTone(r.status)}>{runStatusLabel(r.status)}</Badge>}
                onPress={() => router.setParams({ tripId: r.tripId })}
              />
            ))
        }
      </QueryState>
    </>
  );
}
