/**
 * Manager map on every platform: MapLibre, same tiles and approach as src/components/TransitMap.tsx (offline it
 * draws from the saved campus map, useMapStyleUrl).
 * Many buses (coloured by GPS freshness, label says the bus), optional route with stops and wait pins.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef } from "@maplibre/maplibre-react-native";
import { BusFront } from "lucide-react-native";
import { useMapStyleUrl } from "@/lib/offline-map";
import { useTheme } from "@/lib/theme-context";
import {
  DEFAULT_CENTER,
  FRESHNESS_COLOR,
  allPoints,
  boundsOf,
  useRouteLine,
  validCoord,
  type FleetMapHandle,
  type FleetMapProps,
} from "./fleet-map-shared";

export const FleetMap = forwardRef<FleetMapHandle, FleetMapProps>(function FleetMap(
  { buses = [], stops = [], pins = [], onBusPress, accessibilityLabel },
  ref
) {
  const { isDark, colors } = useTheme();
  const mapStyle = useMapStyleUrl();
  const cam = useRef<CameraRef | null>(null);
  const fitted = useRef(false);
  const line = useRouteLine(stops);
  const validBuses = useMemo(() => buses.filter((b) => validCoord(b.latitude, b.longitude)), [buses]);
  const validStops = useMemo(() => stops.filter((s) => validCoord(s.latitude, s.longitude)), [stops]);
  const validPins = useMemo(() => pins.filter((p) => validCoord(p.latitude, p.longitude)), [pins]);
  const pts = useMemo(() => allPoints(line, validBuses, validPins), [line, validBuses, validPins]);

  const fitAll = useCallback(() => {
    const b = boundsOf(pts);
    if (b) cam.current?.fitBounds(b, { padding: { top: 48, right: 48, bottom: 48, left: 48 }, duration: 400 });
    else if (pts[0]) cam.current?.easeTo({ center: pts[0], zoom: 15, duration: 400 });
  }, [pts]);
  const focus = useCallback((lat: number, lng: number) => {
    if (validCoord(lat, lng)) cam.current?.easeTo({ center: [lng, lat], zoom: 15.5, duration: 400 });
  }, []);
  useImperativeHandle(ref, () => ({ fitAll, focus }), [fitAll, focus]);

  useEffect(() => {
    if (fitted.current || pts.length === 0) return;
    const t = setTimeout(() => {
      fitAll();
      fitted.current = true;
    }, 350);
    return () => clearTimeout(t);
  }, [pts.length, fitAll]);

  const center = pts[0] ?? [DEFAULT_CENTER.longitude, DEFAULT_CENTER.latitude];
  const routeGeo = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: line.length >= 2 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } }] : [],
    }),
    [line]
  );

  return (
    <View style={[styles.wrap, { backgroundColor: colors.subtle }]} accessible={false} accessibilityLabel={accessibilityLabel}>
      <Map style={styles.map} mapStyle={mapStyle} attribution attributionPosition={{ bottom: 8, left: 8 }} logo={false} compass compassPosition={{ top: 12, left: 12 }}>
        <Camera ref={cam} initialViewState={{ center: center as [number, number], zoom: 12.5 }} minZoom={4} maxZoom={18.5} />
        {routeGeo.features.length > 0 ? (
          <GeoJSONSource id="tm-route-source" data={routeGeo}>
            <Layer id="tm-route-casing" type="line" paint={{ "line-color": isDark ? "#0a0a0c" : "#ffffff", "line-width": 8, "line-opacity": 0.9 }} layout={{ "line-cap": "round", "line-join": "round" }} />
            <Layer id="tm-route-line" type="line" paint={{ "line-color": "#2563EB", "line-width": 5, "line-opacity": 0.95 }} layout={{ "line-cap": "round", "line-join": "round" }} />
          </GeoJSONSource>
        ) : null}
        {validStops.map((s) => (
          <Marker key={`stop-${s.id}`} id={`stop-${s.id}`} lngLat={[s.longitude, s.latitude]} anchor="center">
            <View style={styles.stopWrap}>
              <View
                style={[
                  styles.stopDot,
                  s.current
                    ? { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.success, borderColor: "#ffffff" }
                    : { borderColor: s.passed ? colors.mutedForeground : "#2563EB", backgroundColor: s.passed ? colors.subtle : "#ffffff" },
                ]}
              />
              {s.badge ? (
                <View style={[styles.badge, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.badgeText, { color: colors.foreground }]} numberOfLines={1}>
                    {s.badge}
                  </Text>
                </View>
              ) : null}
            </View>
          </Marker>
        ))}
        {validPins.map((p) => (
          <Marker key={`pin-${p.id}`} id={`pin-${p.id}`} lngLat={[p.longitude, p.latitude]} anchor="center">
            <View style={[styles.pin, { backgroundColor: colors.warning, borderColor: "#ffffff" }]}>
              <Text style={styles.pinText} numberOfLines={1}>
                Wait: {p.label}
              </Text>
            </View>
          </Marker>
        ))}
        {validBuses.map((b) => (
          <Marker key={`bus-${b.id}`} id={`bus-${b.id}`} lngLat={[b.longitude, b.latitude]} anchor="center" onPress={() => onBusPress?.(b.id)}>
            <View style={[styles.bus, { backgroundColor: FRESHNESS_COLOR[b.freshness] }]} accessibilityLabel={`${b.label}, GPS ${b.freshness}`}>
              <BusFront size={14} color="#ffffff" strokeWidth={2.4} />
              <Text style={styles.busText} numberOfLines={1}>
                {b.label}
              </Text>
            </View>
          </Marker>
        ))}
      </Map>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: "hidden" },
  map: { flex: 1 },
  stopWrap: { alignItems: "center" },
  stopDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5 },
  badge: { marginTop: 2, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1, maxWidth: 110 },
  badgeText: { fontSize: 12, fontWeight: "700" },
  pin: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 2, maxWidth: 140 },
  pinText: { color: "#000000", fontSize: 12, fontWeight: "700" },
  bus: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 2.5, borderColor: "#ffffff", elevation: 4, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  busText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
});
