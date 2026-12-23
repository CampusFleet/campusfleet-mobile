/**
 * Simple map for placing one point (stop, depot, parking area): tap the map or drag the pin. Optional
 * circle shows an area radius; optional reference pin (campus gate) and context pins (other stops).
 * iOS / web use MapLibre like src/components/TransitMap.tsx; Android uses Google Maps (PinPickerMap.android.tsx).
 */
import { useEffect, useMemo, useRef } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Camera, GeoJSONSource, Layer, Map, Marker, ViewAnnotation, type CameraRef } from "@maplibre/maplibre-react-native";
import { MapPin } from "lucide-react-native";
import { MAP_STYLES } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { circlePolygon, type LatLng, type PinPickerProps } from "./pin-picker-shared";

export type { PinPickerProps } from "./pin-picker-shared";

export function PinPickerMap({ value, onChange, radiusM, reference, others = [], style, height = 280 }: PinPickerProps) {
  const { isDark, colors } = useTheme();
  const cameraRef = useRef<CameraRef | null>(null);
  const center: [number, number] = value
    ? [value.longitude, value.latitude]
    : reference
      ? [reference.longitude, reference.latitude]
      : others[0]
        ? [others[0].longitude, others[0].latitude]
        : [79.514496, 29.220936];
  const circle = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: value && radiusM ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [circlePolygon(value, radiusM)] } }] : [],
    }),
    [value, radiusM]
  );
  const lastKey = useRef("");
  useEffect(() => {
    if (!value) return;
    const key = `${value.latitude.toFixed(5)},${value.longitude.toFixed(5)}`;
    if (lastKey.current === "") {
      lastKey.current = key;
      return;
    }
    lastKey.current = key;
    cameraRef.current?.easeTo({ center: [value.longitude, value.latitude], duration: 250 });
  }, [value]);
  const set = (p: LatLng) => onChange({ latitude: Number(p.latitude.toFixed(6)), longitude: Number(p.longitude.toFixed(6)) });
  return (
    <View
      style={[styles.wrap, { height, borderColor: colors.border, backgroundColor: colors.subtle }, style]}
      accessibilityLabel="Map. Tap the map or drag the pin to place it. You can also type the position below."
    >
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={isDark ? MAP_STYLES.dark : MAP_STYLES.light}
        attribution
        attributionPosition={{ bottom: 8, left: 8 }}
        logo={false}
        onPress={(e) => {
          const ll = (e.nativeEvent as any)?.lngLat;
          if (Array.isArray(ll) && ll.length === 2) set({ latitude: ll[1], longitude: ll[0] });
        }}
      >
        <Camera ref={cameraRef} initialViewState={{ center, zoom: 15.5 }} minZoom={4} maxZoom={19} />
        {circle.features.length ? (
          <GeoJSONSource id="pin-area" data={circle}>
            <Layer id="pin-area-fill" type="fill" paint={{ "fill-color": colors.primary, "fill-opacity": 0.15 }} />
            <Layer id="pin-area-line" type="line" paint={{ "line-color": colors.primary, "line-width": 2 }} />
          </GeoJSONSource>
        ) : null}
        {others.map((o) => (
          <Marker key={`o-${o.id}`} id={`o-${o.id}`} lngLat={[o.longitude, o.latitude]} anchor="center">
            <View style={[styles.dot, { borderColor: colors.primary, backgroundColor: "#ffffff" }]} />
          </Marker>
        ))}
        {reference ? (
          <Marker id="pin-ref" lngLat={[reference.longitude, reference.latitude]} anchor="center">
            <View style={[styles.refPin, { backgroundColor: "#0f172a" }]}>
              <Text style={styles.refText} numberOfLines={1}>
                {reference.label}
              </Text>
            </View>
          </Marker>
        ) : null}
        {value ? (
          <ViewAnnotation
            id="pin-value"
            lngLat={[value.longitude, value.latitude]}
            anchor="bottom"
            draggable
            onDragEnd={(e) => {
              const ll = (e.nativeEvent as any)?.lngLat;
              if (Array.isArray(ll) && ll.length === 2) set({ latitude: ll[1], longitude: ll[0] });
            }}
          >
            <View style={[styles.pin, { backgroundColor: colors.danger }]}>
              <MapPin size={18} color="#ffffff" />
            </View>
          </ViewAnnotation>
        ) : null}
      </Map>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  pin: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#ffffff" },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5 },
  refPin: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 2, borderColor: "#ffffff" },
  refText: { color: "#ffffff", fontSize: 12, fontWeight: "700" },
});
