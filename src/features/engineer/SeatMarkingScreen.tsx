/**
 * /engineer/cameras/:busId/seats?channel=CH1: mark the bus seats on one camera (web: SeatMarkingSheet).
 * Pick a seat chip, then drag a box over that seat's backrest on the empty-bus picture; "Cabin" marks the inside
 * of the bus. Boxes are saved as fractions of the picture.
 *
 * The first empty-bus picture comes from the live video (the web grabs a frame in its own player). The app has no
 * in-app player, so it can mark and fix seats on the picture already saved for this camera, and says so when
 * there is none yet.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Image, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { Eraser } from "lucide-react-native";
import { Alert, Button, CONTENT_MAX_WIDTH, QueryState, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useSaveSeats, useSeats } from "./api";
import { kitStyles } from "./components/kit";
import { seatOrder, toBox } from "./logic";
import type { Box } from "./schemas";

const CABIN = "Cabin";

export function SeatMarkingScreen({ busId, channel, busLabel }: { busId: number; channel: string; busLabel: string }) {
  const { colors } = useTheme();
  const query = useSeats(busId, channel);

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentInsetAdjustmentBehavior="automatic">
      <View style={styles.content}>
        <QueryState query={query} skeleton={<Skeleton lines={2} height={200} />}>
          {(d) =>
            d.picture && d.calibration ? (
              <Marker
                key={query.dataUpdatedAt}
                busId={busId}
                channel={channel}
                busLabel={busLabel}
                seatNames={d.seatNames}
                canEdit={d.canEdit}
                picture={d.picture}
                width={d.calibration.width}
                height={d.calibration.height}
                initialSeats={d.calibration.seats}
                initialCabin={d.calibration.cabin}
              />
            ) : (
              <View style={{ gap: SPACING.md }}>
                <Alert tone="info" title="No empty-bus picture for this camera yet">
                  The picture is taken from the live video while the bus is empty. The app cannot capture a frame from live video yet, so take the first picture on the
                  website (Bus cameras → Cameras → Mark seats). After that you can mark and fix the seats here.
                </Alert>
                <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{d.seatNames.length} seats on this bus's seat map.</Text>
              </View>
            )
          }
        </QueryState>
      </View>
    </ScrollView>
  );
}

function Marker({
  busId,
  channel,
  busLabel,
  seatNames,
  canEdit,
  picture,
  width,
  height,
  initialSeats,
  initialCabin,
}: {
  busId: number;
  channel: string;
  busLabel: string;
  seatNames: string[];
  canEdit: boolean;
  picture: string;
  width: number;
  height: number;
  initialSeats: Record<string, Box>;
  initialCabin: Box | null;
}) {
  const { colors } = useTheme();
  const save = useSaveSeats(busId, channel);
  const chips = useMemo(() => [CABIN, ...[...seatNames].sort(seatOrder)], [seatNames]);
  const [boxes, setBoxes] = useState<Record<string, Box>>(initialSeats);
  const [cabin, setCabin] = useState<Box | null>(initialCabin);
  const [current, setCurrent] = useState<string>(seatNames.length ? [...seatNames].sort(seatOrder)[0] : CABIN);
  const [drag, setDrag] = useState<Box | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const size = useRef({ w: 1, h: 1 });
  const start = useRef({ x: 0, y: 0 });
  // PanResponder is created once; read the latest values through a ref.
  const latest = useRef({ current, boxes, seatNames, canEdit });
  useEffect(() => {
    latest.current = { current, boxes, seatNames, canEdit };
  });

  const commit = (b: Box | null) => {
    setDrag(null);
    if (!b) return;
    const { current: seat, boxes: now, seatNames: names } = latest.current;
    if (seat === CABIN) setCabin(b);
    else {
      setBoxes({ ...now, [seat]: b });
      const next = [...names].sort(seatOrder).find((s) => s !== seat && !now[s]);
      if (next) setCurrent(next);
    }
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => latest.current.canEdit,
        onMoveShouldSetPanResponder: () => latest.current.canEdit,
        onStartShouldSetPanResponderCapture: () => latest.current.canEdit,
        onMoveShouldSetPanResponderCapture: () => latest.current.canEdit,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const { w, h } = size.current;
          start.current = { x: e.nativeEvent.locationX / w, y: e.nativeEvent.locationY / h };
          setDrag(null);
        },
        onPanResponderMove: (_e, g) => {
          const { w, h } = size.current;
          const s = start.current;
          setDrag(toBox(s.x, s.y, s.x + g.dx / w, s.y + g.dy / h));
        },
        onPanResponderRelease: (_e, g) => {
          const { w, h } = size.current;
          const s = start.current;
          commit(toBox(s.x, s.y, s.x + g.dx / w, s.y + g.dy / h));
        },
        onPanResponderTerminate: () => setDrag(null),
      }),
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const onLayout = (e: LayoutChangeEvent) => {
    size.current = { w: Math.max(1, e.nativeEvent.layout.width), h: Math.max(1, e.nativeEvent.layout.height) };
  };

  const marked = Object.keys(boxes).length;
  const currentHasBox = current === CABIN ? Boolean(cabin) : Boolean(boxes[current]);

  const clear = () => {
    if (current === CABIN) setCabin(null);
    else {
      const next = { ...boxes };
      delete next[current];
      setBoxes(next);
    }
  };

  const onSave = () => {
    setMessage(null);
    save.mutate(
      { seats: boxes, cabin, width, height, picture },
      {
        onSuccess: () => setMessage({ tone: "success", text: `${busLabel} ${channel}: ${marked} seats marked.` }),
        onError: (e) => setMessage({ tone: "danger", text: e.message }),
      }
    );
  };

  const shown = (b: Box) => ({ left: `${b[0] * 100}%`, top: `${b[1] * 100}%`, width: `${(b[2] - b[0]) * 100}%`, height: `${(b[3] - b[1]) * 100}%` }) as const;

  return (
    <View style={{ gap: SPACING.md }}>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
        Pick a seat below, then drag a box over that seat's backrest. Mark only the seats you can see. Draw “Cabin” around the inside of the bus so people outside the
        windows are not counted.
      </Text>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} accessibilityLabel="Seat to mark">
        {chips.map((s) => {
          const done = s === CABIN ? Boolean(cabin) : Boolean(boxes[s]);
          const on = current === s;
          return (
            <Pressable
              key={s}
              onPress={() => setCurrent(s)}
              accessibilityRole="button"
              accessibilityLabel={`${s}${done ? ", marked" : ", not marked"}`}
              accessibilityState={{ selected: on }}
              style={[
                styles.chip,
                {
                  backgroundColor: on ? colors.primary : done ? colors.successSoft : colors.card,
                  borderColor: on ? colors.primary : done ? colors.successBorder : colors.border,
                },
              ]}
            >
              <Text style={[TYPE.labelStrong, { color: on ? colors.primaryForeground : done ? colors.success : colors.foreground }]}>
                {done && !on ? `✓ ${s}` : s}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View
        onLayout={onLayout}
        {...pan.panHandlers}
        style={[styles.surface, { aspectRatio: width / height }]}
        accessibilityLabel={`Picture of ${busLabel} ${channel}. Drag to draw the box for ${current}.`}
      >
        <Image source={{ uri: `data:image/jpeg;base64,${picture}` }} style={StyleSheet.absoluteFill} resizeMode="stretch" accessibilityIgnoresInvertColors />
        {cabin ? <View pointerEvents="none" style={[styles.box, shown(cabin), { borderColor: colors.info, borderStyle: "dashed" }]} /> : null}
        {Object.entries(boxes).map(([k, b]) => (
          <View
            key={k}
            pointerEvents="none"
            style={[styles.box, shown(b), { borderColor: k === current ? colors.primary : colors.warning, backgroundColor: k === current ? "rgba(124,58,237,0.2)" : "transparent" }]}
          >
            <Text style={styles.boxLabel}>{k}</Text>
          </View>
        ))}
        {drag ? <View pointerEvents="none" style={[styles.box, shown(drag), { borderColor: colors.primary, backgroundColor: "rgba(124,58,237,0.2)" }]} /> : null}
      </View>

      <View style={[kitStyles.row, { flexWrap: "wrap" }]}>
        <Text style={[TYPE.body, { color: colors.mutedForeground, flex: 1 }]}>
          {marked} of {seatNames.length} seats marked{cabin ? " · cabin set" : ""}
        </Text>
        {canEdit && currentHasBox ? (
          <Button variant="secondary" label={`Clear ${current}`} icon={<Eraser size={16} color={colors.foreground} />} onPress={clear} />
        ) : null}
      </View>

      {canEdit ? (
        <Button size="lg" label={`Save ${marked} seats`} loading={save.isPending} disabled={marked === 0} onPress={onSave} />
      ) : (
        <Alert tone="info" title="View only">
          Only transport engineers can mark seats.
        </Alert>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: CONTENT_MAX_WIDTH, alignSelf: "center", padding: SPACING.lg, gap: SPACING.lg, paddingBottom: 32 },
  chip: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, borderRadius: RADII.control, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  surface: { width: "100%", borderRadius: RADII.card, overflow: "hidden", backgroundColor: "#000" },
  box: { position: "absolute", borderWidth: 2 },
  boxLabel: { position: "absolute", top: 0, left: 2, color: "#fff", fontSize: 12, fontWeight: "700", textShadowColor: "#000", textShadowRadius: 2 },
});
