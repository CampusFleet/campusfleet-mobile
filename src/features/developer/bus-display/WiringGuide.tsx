/**
 * Door display wiring guide, from the one pin map in src/core/bus-display/wiring.ts (website: WiringGuide.tsx).
 * Step 1 of the setup. Each part has a diagram (react-native-svg) with the module's pins on the left and the ESP32's
 * on the right; "Next wire" draws one wire at a time in its colour (react-native-reanimated, off when the phone asks
 * for less motion). The same wires are listed as text below each diagram for screen readers.
 */
import { useEffect, useMemo, useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, G, Path, Rect, Text as SvgText } from "react-native-svg";
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { ChevronLeft, ChevronRight, Info, PlayCircle, SquareCheck } from "lucide-react-native";
import { Alert, Button, Card } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import type { WiringVideo } from "@/core/bus-display/api-types";
import { BEFORE_POWER_CHECKS, IN_THE_BUS, PARTS_LIST, WIRING, type WiringPart } from "@/core/bus-display/wiring";
import { useTheme } from "@/lib/theme-context";
import { CardHeader, kitStyles } from "@/features/engineer/components/kit";
import { DIAGRAM, UNPLUG_TEXT, WIRE_HEX, wireLabel, wiringLayout } from "./logic";
import { WiringVideoCard } from "./WiringVideo";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** The wire being placed: drawn from the module pin to the board pin. */
function DrawnWire({ d, length, color, outline, width, animate }: { d: string; length: number; color: string; outline: string; width: number; animate: boolean }) {
  const progress = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (!animate) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) }));
  }, [animate, d, progress]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.get()) }));
  const dash = [length, length];
  return (
    <>
      <AnimatedPath d={d} fill="none" stroke={outline} strokeOpacity={0.45} strokeWidth={width + 3} strokeLinecap="round" strokeDasharray={dash} animatedProps={animatedProps} />
      <AnimatedPath d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={dash} animatedProps={animatedProps} />
    </>
  );
}

/** Module pins ↔ ESP32 pins. Wires up to `current` are drawn; the current one last, thicker and animated. */
export function WiringDiagram({ part, current, animate }: { part: WiringPart; current: number; animate: boolean }) {
  const { colors } = useTheme();
  const layout = useMemo(() => wiringLayout(part), [part]);
  const [width, setWidth] = useState<number>(DIAGRAM.width);
  const { module, board, wires } = layout;
  const shown = wires.filter((w) => w.index <= current);
  const active = wires[current];
  const boardFill = new Map<string, string>();
  for (const w of shown) boardFill.set(w.wire.boardPin, WIRE_HEX[w.wire.color]);
  // Pin labels stay at least 12 px on screen however narrow the diagram is drawn.
  const fontSize = Math.max(14, Math.ceil((12.5 * DIAGRAM.width) / Math.max(1, width)));
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width || DIAGRAM.width);
  const pin = (x: number, y: number, fill: string | null, isActive: boolean, key: string) =>
    fill ? (
      <Circle key={key} cx={x} cy={y} r={isActive ? 7 : 5} fill={fill} stroke={colors.foreground} strokeWidth={isActive ? 2.5 : 1.5} />
    ) : (
      <Circle key={key} cx={x} cy={y} r={5} fill={colors.card} stroke={colors.mutedForeground} strokeWidth={1.5} />
    );
  return (
    <View
      onLayout={onLayout}
      style={{ width: "100%", maxWidth: 420, alignSelf: "center", aspectRatio: layout.width / layout.height }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${part.title} wiring: ${part.wires.length} wires to the ESP32 board. Each wire is listed below.`}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${layout.width} ${layout.height}`}>
        {[module, board].map((box) => (
          <G key={box.title}>
            <Rect x={box.x} y={box.y} width={box.w} height={box.h} rx={14} fill={colors.subtle} stroke={colors.border} strokeWidth={1.5} />
            <SvgText x={box.x + box.w / 2} y={box.y + 26} textAnchor="middle" fontSize={fontSize} fontWeight="600" fill={colors.foreground}>
              {box.title}
            </SvgText>
          </G>
        ))}
        {module.pins.map((p, i) => (
          <SvgText
            key={`ml-${p.label}`}
            x={p.x - 14}
            y={p.y + fontSize * 0.35}
            textAnchor="end"
            fontSize={fontSize}
            fontWeight={i === current ? "700" : "500"}
            fill={i <= current ? colors.foreground : colors.mutedForeground}
          >
            {p.label}
          </SvgText>
        ))}
        {board.pins.map((p) => (
          <SvgText
            key={`bl-${p.label}`}
            x={p.x + 14}
            y={p.y + fontSize * 0.35}
            textAnchor="start"
            fontSize={fontSize}
            fontWeight={p.label === active?.wire.boardPin ? "700" : "500"}
            fill={boardFill.has(p.label) ? colors.foreground : colors.mutedForeground}
          >
            {p.label}
          </SvgText>
        ))}
        {shown
          .filter((w) => w.index !== current)
          .map((w) => (
            <G key={`w-${w.index}`}>
              <Path d={w.d} fill="none" stroke={colors.foreground} strokeOpacity={0.45} strokeWidth={6} strokeLinecap="round" />
              <Path d={w.d} fill="none" stroke={WIRE_HEX[w.wire.color]} strokeWidth={3} strokeLinecap="round" />
            </G>
          ))}
        {active ? (
          <DrawnWire key={`now-${current}`} d={active.d} length={active.length} color={WIRE_HEX[active.wire.color]} outline={colors.foreground} width={4.5} animate={animate} />
        ) : null}
        {module.pins.map((p, i) => pin(p.x, p.y, i <= current ? WIRE_HEX[part.wires[i].color] : null, i === current, `mp-${p.label}`))}
        {board.pins.map((p) => pin(p.x, p.y, boardFill.get(p.label) ?? null, p.label === active?.wire.boardPin, `bp-${p.label}`))}
      </Svg>
    </View>
  );
}

function WiringPartCard({ part, animate }: { part: WiringPart; animate: boolean }) {
  const { colors } = useTheme();
  const [current, setCurrent] = useState(0);
  const total = part.wires.length;
  const wire = part.wires[current];
  return (
    <Card>
      <Text style={[TYPE.sectionTitle, { color: colors.foreground }]} accessibilityRole="header">
        {part.title} <Text style={{ fontWeight: "400", color: colors.mutedForeground }}>· {part.model}</Text>
      </Text>
      <WiringDiagram part={part} current={current} animate={animate} />
      <View accessibilityLiveRegion="polite" style={{ alignItems: "center", gap: 2 }}>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
          Wire {current + 1} of {total}
        </Text>
        <Text style={[TYPE.body, { color: colors.foreground, textAlign: "center" }]}>
          <Text style={{ fontWeight: "700" }}>{wireLabel(wire)}</Text>
          <Text style={{ color: colors.mutedForeground }}>
            {" "}
            · {wire.color} wire · {wire.role}
          </Text>
        </Text>
      </View>
      <View style={[kitStyles.row, { justifyContent: "center" }]}>
        <Button
          variant="secondary"
          label="Previous wire"
          accessibilityLabel={`Previous wire, ${part.title}`}
          icon={<ChevronLeft size={16} color={colors.foreground} />}
          disabled={current === 0}
          onPress={() => setCurrent((c) => Math.max(0, c - 1))}
        />
        <Button
          variant="secondary"
          label="Next wire"
          accessibilityLabel={`Next wire, ${part.title}`}
          icon={<ChevronRight size={16} color={colors.foreground} />}
          disabled={current === total - 1}
          onPress={() => setCurrent((c) => Math.min(total - 1, c + 1))}
        />
      </View>
      <View style={{ gap: 2 }} accessibilityLabel={`${part.title}: all wires`}>
        {part.wires.map((w, i) => (
          <View key={`${w.modulePin}-${w.boardPin}`} style={[kitStyles.row, { alignItems: "flex-start", paddingVertical: 4, paddingHorizontal: 6, borderRadius: 10, backgroundColor: i === current ? colors.subtle : "transparent" }]}>
            <View style={{ width: 12, height: 12, borderRadius: 6, marginTop: 4, borderWidth: 1, borderColor: colors.border, backgroundColor: WIRE_HEX[w.color] }} />
            <Text style={[TYPE.body, { color: colors.foreground, flex: 1 }]}>
              <Text style={{ fontWeight: "600" }}>{wireLabel(w)}</Text>
              <Text style={{ color: colors.mutedForeground }}>
                {" "}
                · {w.color} · {w.role}
              </Text>
            </Text>
          </View>
        ))}
      </View>
      {part.leaveEmpty.length ? (
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
          <Text style={{ fontWeight: "600", color: colors.foreground }}>Leave empty: </Text>
          {part.leaveEmpty.join(", ")}
        </Text>
      ) : null}
      {part.notes.map((n) => (
        <View key={n} style={[kitStyles.row, { alignItems: "flex-start" }]}>
          <Info size={16} color={colors.info} style={{ marginTop: 2 }} />
          <Text style={[TYPE.body, { color: colors.mutedForeground, flex: 1 }]}>{n}</Text>
        </View>
      ))}
    </Card>
  );
}

function Bullets({ items }: { items: string[] }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      {items.map((t) => (
        <View key={t} style={[kitStyles.row, { alignItems: "flex-start" }]}>
          <Text style={[TYPE.body, { color: colors.mutedForeground }]}>•</Text>
          <Text style={[TYPE.body, { color: colors.foreground, flex: 1 }]}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

/** The whole guide: parts, each wire of each part, the checks before power and fitting it in the bus. */
export function WiringGuide({ video }: { video?: WiringVideo | null }) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const [showVideo, setShowVideo] = useState(false);
  return (
    <View style={{ gap: SPACING.lg }}>
      <Alert tone="warning">{UNPLUG_TEXT}</Alert>
      {video ? (
        showVideo ? (
          <Card>
            <WiringVideoCard video={video} />
          </Card>
        ) : (
          <Button variant="secondary" label="Watch the wiring video" icon={<PlayCircle size={18} color={colors.foreground} />} onPress={() => setShowVideo(true)} />
        )
      ) : null}
      <Card>
        <CardHeader title="What you need" />
        <Bullets items={PARTS_LIST} />
      </Card>
      {WIRING.map((part) => (
        <WiringPartCard key={part.id} part={part} animate={!reduceMotion} />
      ))}
      <Card>
        <CardHeader title="Before you plug it in" />
        <View style={{ gap: 6 }}>
          {BEFORE_POWER_CHECKS.map((c) => (
            <View key={c} style={[kitStyles.row, { alignItems: "flex-start" }]}>
              <SquareCheck size={16} color={colors.primary} style={{ marginTop: 2 }} />
              <Text style={[TYPE.body, { color: colors.foreground, flex: 1 }]}>{c}</Text>
            </View>
          ))}
        </View>
      </Card>
      <Card>
        <CardHeader title="In the bus" />
        <Bullets items={IN_THE_BUS} />
      </Card>
    </View>
  );
}
