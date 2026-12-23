/**
 * Manager map on Android: Google Maps via react-native-maps, same approach as src/components/TransitMap.android.tsx
 * (custom markers snapshot briefly, then freeze; dark style without a Map ID).
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, type LatLng, type MapStyleElement } from "react-native-maps";
import { BusFront } from "lucide-react-native";
import { useTheme } from "@/lib/theme-context";
import {
  DEFAULT_CENTER,
  FRESHNESS_COLOR,
  allPoints,
  useRouteLine,
  validCoord,
  type FleetMapHandle,
  type FleetMapProps,
} from "./fleet-map-shared";

const DARK_MAP_STYLE: MapStyleElement[] = [
  { elementType: "geometry", stylers: [{ color: "#141418" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#9ca3af" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0a0a0c" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#27272e" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#363642" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0d1b2a" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#122119" }] },
];

function StableMarker({ coordinate, onPress, renderKey, zIndex, children }: { coordinate: LatLng; onPress?: () => void; renderKey: string; zIndex?: number; children: ReactNode }) {
  const [tracks, setTracks] = useState(true);
  useEffect(() => {
    setTracks(true);
    const t = setTimeout(() => setTracks(false), 450);
    return () => clearTimeout(t);
  }, [renderKey]);
  return (
    <Marker coordinate={coordinate} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={tracks} onPress={onPress} zIndex={zIndex}>
      {children}
    </Marker>
  );
}

export const FleetMap = forwardRef<FleetMapHandle, FleetMapProps>(function FleetMap(
  { buses = [], stops = [], pins = [], onBusPress, accessibilityLabel },
  ref
) {
  const { isDark, colors } = useTheme();
  const map = useRef<MapView | null>(null);
  const [ready, setReady] = useState(false);
  const fitted = useRef(false);
  const line = useRouteLine(stops);
  const validBuses = useMemo(() => buses.filter((b) => validCoord(b.latitude, b.longitude)), [buses]);
  const validStops = useMemo(() => stops.filter((s) => validCoord(s.latitude, s.longitude)), [stops]);
  const validPins = useMemo(() => pins.filter((p) => validCoord(p.latitude, p.longitude)), [pins]);
  const pts = useMemo(() => allPoints(line, validBuses, validPins).map(([longitude, latitude]) => ({ latitude, longitude })), [line, validBuses, validPins]);
  const routeLine = useMemo(() => line.map(([longitude, latitude]) => ({ latitude, longitude })), [line]);

  const fitAll = useCallback(() => {
    if (!ready || !map.current || pts.length === 0) return;
    if (pts.length === 1) map.current.animateCamera({ center: pts[0], zoom: 15 }, { duration: 400 });
    else map.current.fitToCoordinates(pts, { edgePadding: { top: 56, right: 48, bottom: 56, left: 48 }, animated: true });
  }, [ready, pts]);
  const focus = useCallback(
    (lat: number, lng: number) => {
      if (ready && validCoord(lat, lng)) map.current?.animateCamera({ center: { latitude: lat, longitude: lng }, zoom: 15.5 }, { duration: 400 });
    },
    [ready]
  );
  useImperativeHandle(ref, () => ({ fitAll, focus }), [fitAll, focus]);

  useEffect(() => {
    if (!ready || fitted.current || pts.length === 0) return;
    const t = setTimeout(() => {
      fitAll();
      fitted.current = true;
    }, 300);
    return () => clearTimeout(t);
  }, [ready, pts.length, fitAll]);

  const start = pts[0] ?? DEFAULT_CENTER;
  return (
    <View style={[styles.wrap, { backgroundColor: colors.subtle }]} accessibilityLabel={accessibilityLabel}>
      <MapView
        ref={map}
        provider={PROVIDER_GOOGLE}
        style={styles.map}
        initialRegion={{ latitude: start.latitude, longitude: start.longitude, latitudeDelta: 0.08, longitudeDelta: 0.08 }}
        customMapStyle={isDark ? DARK_MAP_STYLE : []}
        showsCompass
        showsMyLocationButton={false}
        toolbarEnabled={false}
        moveOnMarkerPress={false}
        minZoomLevel={4}
        maxZoomLevel={20}
        onMapReady={() => setReady(true)}
      >
        {routeLine.length >= 2 ? (
          <>
            <Polyline coordinates={routeLine} strokeColor={isDark ? "#0a0a0c" : "#ffffff"} strokeWidth={8} lineCap="round" lineJoin="round" zIndex={1} />
            <Polyline coordinates={routeLine} strokeColor="#2563EB" strokeWidth={5} lineCap="round" lineJoin="round" zIndex={2} />
          </>
        ) : null}
        {validStops.map((s) => (
          <StableMarker key={`stop-${s.id}`} coordinate={{ latitude: s.latitude, longitude: s.longitude }} renderKey={`${s.current}-${s.passed}-${s.badge ?? ""}-${isDark}`} zIndex={3}>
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
          </StableMarker>
        ))}
        {validPins.map((p) => (
          <StableMarker key={`pin-${p.id}`} coordinate={{ latitude: p.latitude, longitude: p.longitude }} renderKey={p.label} zIndex={4}>
            <View style={[styles.pin, { backgroundColor: colors.warning, borderColor: "#ffffff" }]}>
              <Text style={styles.pinText} numberOfLines={1}>
                Wait: {p.label}
              </Text>
            </View>
          </StableMarker>
        ))}
        {validBuses.map((b) => (
          <StableMarker
            key={`bus-${b.id}`}
            coordinate={{ latitude: b.latitude, longitude: b.longitude }}
            renderKey={`${b.label}-${b.freshness}`}
            onPress={() => onBusPress?.(b.id)}
            zIndex={5}
          >
            <View style={[styles.bus, { backgroundColor: FRESHNESS_COLOR[b.freshness] }]}>
              <BusFront size={14} color="#ffffff" strokeWidth={2.4} />
              <Text style={styles.busText} numberOfLines={1}>
                {b.label}
              </Text>
            </View>
          </StableMarker>
        ))}
      </MapView>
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
  bus: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 2.5, borderColor: "#ffffff", elevation: 4 },
  busText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
});
