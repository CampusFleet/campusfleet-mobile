/**
 * Read-only roll call of one run (web RollCallCard readOnly): who said in the bus, coming, not coming or did
 * not answer, with the far-away and head-count warnings. Only the run's crew starts, reminds or closes it.
 */
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { ChevronDown, ChevronRight, Phone } from "lucide-react-native";
import { Alert, Badge, Card, IconButton, SectionTitle, WithInfo } from "@/components/ui";
import { useTheme } from "@/lib/theme-context";
import { useRollCall } from "../api";
import { timeIst } from "../format";
import type { RollCallTally } from "../schemas";
import { BadgeRow, Body, Muted } from "./kit";

const GROUPS: { key: keyof RollCallTally["buckets"]; label: string; tone: "green" | "blue" | "amber" | "neutral" }[] = [
  { key: "IN_BUS", label: "In bus", tone: "green" },
  { key: "COMING", label: "Coming", tone: "blue" },
  { key: "NOT_COMING", label: "Not coming", tone: "amber" },
  { key: "NO_REPLY", label: "No answer", tone: "neutral" },
];

export function RollCallSummary({ tripId }: { tripId: string }) {
  const { colors } = useTheme();
  const q = useRollCall(tripId);
  const [open, setOpen] = useState<string | null>(null);
  const t = q.data;
  if (!t) return null; // no roll call for this run yet (or still loading): the web hides the card too
  return (
    <Card>
      <SectionTitle>Roll call</SectionTitle>
      <Muted>{`${t.rollCall.status === "ACTIVE" ? "Open" : "Closed"} · round ${t.rollCall.round} of ${t.rollCall.maxRounds} · started ${timeIst(t.rollCall.startedAt)}`}</Muted>
      <BadgeRow>
        {GROUPS.map((g) => (
          <Badge key={g.key} tone={g.tone}>{`${g.label}: ${t.counts[g.key]}`}</Badge>
        ))}
      </BadgeRow>
      {t.headcountWarning ? (
        <Alert tone="warning" title="Head count is lower">
          {`Cameras counted ${t.headcountWarning.people} people but ${t.headcountWarning.inBus} said they are in the bus (${timeIst(t.headcountWarning.countedAt)}).`}
        </Alert>
      ) : null}
      {t.farAway.length > 0 ? <Alert tone="warning" title="Says in bus, far away">{t.farAway.map((r) => r.name).join(", ")}</Alert> : null}
      {t.notCheckedIn.length > 0 ? <Alert tone="info" title="Says in bus, not checked in">{t.notCheckedIn.map((r) => r.name).join(", ")}</Alert> : null}
      {GROUPS.map((g) => {
        const rows = t.buckets[g.key];
        if (!rows.length) return null;
        const isOpen = open === g.key;
        const Icon = isOpen ? ChevronDown : ChevronRight;
        return (
          <View key={g.key} style={{ gap: 6 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              onPress={() => setOpen(isOpen ? null : g.key)}
              style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 }}
            >
              <Icon size={18} color={colors.mutedForeground} />
              <Body strong>{`${g.label} (${rows.length})`}</Body>
            </Pressable>
            {isOpen
              ? rows.map((r) => (
                  <View key={r.studentId} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 24 }}>
                    <View style={{ flex: 1 }}>
                      <Body numberOfLines={1}>{r.name}</Body>
                      {r.etaAt ? <Muted>{`Expected ${timeIst(r.etaAt)}`}</Muted> : null}
                    </View>
                    {r.phone ? (
                      <IconButton label={`Call ${r.name}`} variant="ghost" icon={<Phone size={18} color={colors.primary} />} onPress={() => void Linking.openURL(`tel:${r.phone}`)} />
                    ) : null}
                  </View>
                ))
              : null}
          </View>
        );
      })}
      <WithInfo label="Roll call" info={{ text: "Only the conductor or driver of the bus can start, remind or close it. It also starts by itself before the bus leaves." }}>
        <Muted>The bus crew starts, reminds or closes it.</Muted>
      </WithInfo>
    </Card>
  );
}
