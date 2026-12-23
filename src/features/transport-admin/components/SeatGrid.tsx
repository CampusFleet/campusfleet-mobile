/**
 * Bus seat grid, front row first. Two uses: the bus form (tap a seat to remove / bring it back) and a run's
 * riders (seat colour + text shows taken / boarded / absent; tap a taken seat to see who sits there).
 * Every seat is a 44 pt target with a text label, so status never depends on colour alone.
 */
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GraduationCap } from "lucide-react-native";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { parseSeatLayout, seatMapCells } from "../lib/seat-map";
import type { SeatMap } from "../types";

export type SeatState = "free" | "taken" | "boarded" | "absent";

export function SeatGrid({
  map,
  onToggle,
  states,
  onSeatPress,
  teacherSeats = 0,
  label,
}: {
  map: SeatMap;
  /** Edit mode: tap removes / restores the seat. */
  onToggle?: (code: string) => void;
  /** View mode: state per seat code. */
  states?: Record<string, SeatState>;
  onSeatPress?: (code: string) => void;
  teacherSeats?: number;
  label: string;
}) {
  const { colors } = useTheme();
  const { left } = parseSeatLayout(map.layout);
  const cells = seatMapCells(map);
  const order = cells.filter((c) => c.exists).map((c) => c.code);
  const teacher = new Set(order.slice(0, teacherSeats));
  const rows = Array.from({ length: map.rows }, (_, i) => cells.filter((c) => c.row === i + 1));
  const palette = (s: SeatState | undefined, exists: boolean) => {
    if (!exists) return { bg: "transparent", border: colors.border, fg: colors.mutedForeground };
    if (s === "boarded") return { bg: colors.successSoft, border: colors.success, fg: colors.success };
    if (s === "absent") return { bg: colors.dangerSoft, border: colors.danger, fg: colors.danger };
    if (s === "taken") return { bg: colors.brandSoft, border: colors.primary, fg: colors.brandText };
    return { bg: colors.card, border: colors.input, fg: colors.foreground };
  };
  return (
    <View accessibilityLabel={label} style={{ gap: 6 }}>
      <Text style={[TYPE.label, { color: colors.mutedForeground, textAlign: "center" }]}>Front of the bus</Text>
      {rows.map((row, i) => {
        const L = row.filter((c) => c.side === "left");
        const R = row.filter((c) => c.side === "right");
        const bench = row.find((c) => c.side === "bench");
        const seat = (c: (typeof row)[number]) => {
          const st = states?.[c.code];
          const p = palette(st, c.exists);
          const stateText = !c.exists ? "no seat" : st === "boarded" ? "boarded" : st === "absent" ? "absent" : st === "taken" ? "taken" : "free";
          const press = onToggle ? () => onToggle(c.code) : onSeatPress && st && st !== "free" ? () => onSeatPress(c.code) : undefined;
          return (
            <Pressable
              key={c.code}
              onPress={press}
              disabled={!press}
              accessibilityRole={press ? "button" : undefined}
              accessibilityLabel={`Seat ${c.code}, ${stateText}${teacher.has(c.code) ? ", teacher seat" : ""}`}
              style={[styles.seat, { backgroundColor: p.bg, borderColor: p.border, borderStyle: c.exists ? "solid" : "dashed" }]}
            >
              {teacher.has(c.code) && c.exists ? <GraduationCap size={12} color={p.fg} /> : null}
              <Text style={[styles.seatText, { color: p.fg, textDecorationLine: c.exists ? "none" : "line-through" }]}>{c.code}</Text>
            </Pressable>
          );
        };
        return (
          <View key={i} style={styles.row}>
            <View style={styles.side}>{L.map(seat)}</View>
            <View style={styles.aisle}>{bench ? seat(bench) : null}</View>
            <View style={styles.side}>{R.map(seat)}</View>
          </View>
        );
      })}
      {left === 0 ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Seat layout not set.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 },
  side: { flexDirection: "row", gap: 6 },
  aisle: { width: 48, alignItems: "center" },
  seat: { width: 46, height: 46, borderRadius: 10, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  seatText: { fontSize: 12, fontWeight: "700" },
});
