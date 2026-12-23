import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, type LatLng, type MapStyleElement } from "react-native-maps";
import { BusFront, Home, MapPin, Navigation } from "lucide-react-native";
import { fetchRoadPath } from "@/lib/directions";
import { useTheme } from "@/lib/theme-context";

export interface TransitMapStop {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  skipped?: boolean;
  isMine?: boolean;
  isCurrent?: boolean;
  passed?: boolean;
  badgeText?: string;
}

export interface TransitMapBus {
  id: string | number;
  label: string;
  latitude: number;
  longitude: number;
  speedKmh?: number;
  ageSeconds?: number;
  stale?: boolean;
}

export interface TransitMapPin {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
}

export interface TransitMapHandle {
  focusPoint: (lat: number, lng: number, zoom?: number) => void;
  fitAll: () => void;
  focusBus: () => void;
}

/** Local Google Maps JSON dark style (no Map ID, so Maps SDK for Android stays on the free tier). */
const DARK_MAP_STYLE: MapStyleElement[] = [
  { elementType: "geometry", stylers: [{ color: "#141418" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#9ca3af" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0a0a0c" }] },
  { featureType: "administrative.locality", elementType: "labels.text.fill", stylers: [{ color: "#e5e7eb" }] },
  { featureType: "poi", elementType: "labels.text.fill", stylers: [{ color: "#8b8fa3" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#122119" }] },
  { featureType: "poi.park", elementType: "labels.text.fill", stylers: [{ color: "#5e9c76" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#27272e" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#18181d" }] },
  { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#a1a1aa" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#363642" }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#1c1c22" }] },
  { featureType: "road.highway", elementType: "labels.text.fill", stylers: [{ color: "#d4d4d8" }] },
  { featureType: "transit", elementType: "geometry", stylers: [{ color: "#22222b" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0d1b2a" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#4f6d8a" }] },
];

const LIGHT_MAP_STYLE: MapStyleElement[] = [];

const isValidCoord = (lat?: number | null, lng?: number | null): lat is number =>
  typeof lat === "number" &&
  typeof lng === "number" &&
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  Math.abs(lat) <= 90 &&
  Math.abs(lng) <= 180;

/**
 * Custom React markers on Android Google Maps are snapshotted into bitmaps.
 * Track view changes briefly on mount/updates so SVG icons finish laying out,
 * then freeze to avoid unnecessary GPU/CPU redraws.
 */
function StableMarker({
  coordinate,
  anchor = { x: 0.5, y: 0.5 },
  zIndex,
  onPress,
  renderKey,
  children,
}: {
  coordinate: LatLng;
  anchor?: { x: number; y: number };
  zIndex?: number;
  onPress?: () => void;
  renderKey: string;
  children: ReactNode;
}) {
  const [tracksViewChanges, setTracksViewChanges] = useState(true);

  useEffect(() => {
    setTracksViewChanges(true);
    const t = setTimeout(() => setTracksViewChanges(false), 450);
    return () => clearTimeout(t);
  }, [renderKey]);

  return (
    <Marker
      coordinate={coordinate}
      anchor={anchor}
      zIndex={zIndex}
      tracksViewChanges={tracksViewChanges}
      onPress={onPress}
    >
      {children}
    </Marker>
  );
}

export const TransitMap = forwardRef<
  TransitMapHandle,
  {
    stops?: TransitMapStop[];
    routeColor?: string | null;
    homeCoords?: { latitude: number; longitude: number } | null;
    buses?: TransitMapBus[];
    haltPins?: TransitMapPin[];
    userCoords?: { latitude: number; longitude: number } | null;
    style?: StyleProp<ViewStyle>;
    onStopPress?: (stop: TransitMapStop) => void;
    onBusPress?: (bus: TransitMapBus) => void;
    onMapPress?: (coords: { latitude: number; longitude: number }) => void;
    focusFirstBus?: boolean;
  }
>(function TransitMap(
  {
    stops = [],
    routeColor,
    homeCoords,
    buses = [],
    haltPins = [],
    userCoords,
    style,
    onStopPress,
    onBusPress,
    onMapPress,
    focusFirstBus = false,
  },
  ref
) {
  const { isDark, colors } = useTheme();
  const mapRef = useRef<MapView | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [roadCoords, setRoadCoords] = useState<LatLng[] | null>(null);
  const [walkCoords, setWalkCoords] = useState<LatLng[] | null>(null);
  const hasAutoFittedRef = useRef(false);

  const validStops = useMemo(
    () => stops.filter((s) => isValidCoord(s.latitude, s.longitude)),
    [stops]
  );

  const myStop = useMemo(() => validStops.find((s) => s.isMine) ?? null, [validStops]);
  const validBuses = useMemo(
    () => buses.filter((b) => isValidCoord(b.latitude, b.longitude)),
    [buses]
  );
  const validHalts = useMemo(
    () => haltPins.filter((h) => isValidCoord(h.latitude, h.longitude)),
    [haltPins]
  );
  const hasHome = Boolean(homeCoords && isValidCoord(homeCoords.latitude, homeCoords.longitude));
  const hasUser = Boolean(userCoords && isValidCoord(userCoords.latitude, userCoords.longitude));

  const fallbackRouteCoords = useMemo<LatLng[]>(
    () => validStops.map((s) => ({ latitude: s.latitude, longitude: s.longitude })),
    [validStops]
  );

  const routeKey = useMemo(
    () => validStops.map((s) => `${s.latitude.toFixed(4)},${s.longitude.toFixed(4)}`).join(";"),
    [validStops]
  );

  useEffect(() => {
    let active = true;
    if (validStops.length < 2) {
      setRoadCoords(null);
      return;
    }
    void fetchRoadPath("drive", validStops).then((res) => {
      if (!active) return;
      setRoadCoords(res ? res.coordinates.map(([lng, lat]) => ({ latitude: lat, longitude: lng })) : null);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  const walkKey =
    hasHome && myStop
      ? `${homeCoords!.latitude.toFixed(4)},${homeCoords!.longitude.toFixed(4)};${myStop.latitude.toFixed(4)},${myStop.longitude.toFixed(4)}`
      : "";

  useEffect(() => {
    let active = true;
    if (!hasHome || !myStop || !homeCoords) {
      setWalkCoords(null);
      return;
    }
    void fetchRoadPath("walk", [homeCoords, myStop]).then((res) => {
      if (!active) return;
      setWalkCoords(res ? res.coordinates.map(([lng, lat]) => ({ latitude: lat, longitude: lng })) : null);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkKey]);

  const routeLine = roadCoords ?? fallbackRouteCoords;
  const walkLine = useMemo<LatLng[]>(() => {
    if (walkCoords && walkCoords.length >= 2) return walkCoords;
    if (hasHome && homeCoords && myStop) {
      return [
        { latitude: homeCoords.latitude, longitude: homeCoords.longitude },
        { latitude: myStop.latitude, longitude: myStop.longitude },
      ];
    }
    return [];
  }, [walkCoords, hasHome, homeCoords, myStop]);

  const allPoints = useMemo<LatLng[]>(() => {
    const pts: LatLng[] = [];
    for (const c of routeLine) pts.push(c);
    for (const b of validBuses) pts.push({ latitude: b.latitude, longitude: b.longitude });
    if (hasHome && homeCoords) pts.push({ latitude: homeCoords.latitude, longitude: homeCoords.longitude });
    if (hasUser && userCoords) pts.push({ latitude: userCoords.latitude, longitude: userCoords.longitude });
    for (const h of validHalts) pts.push({ latitude: h.latitude, longitude: h.longitude });
    return pts;
  }, [routeLine, validBuses, hasHome, homeCoords, hasUser, userCoords, validHalts]);

  const initialRegion = useMemo(() => {
    const target =
      (focusFirstBus && validBuses[0]) ||
      validBuses[0] ||
      myStop ||
      (hasHome && homeCoords ? homeCoords : null) ||
      validStops[0] ||
      { latitude: 29.220936, longitude: 79.514496 };
    return {
      latitude: target.latitude,
      longitude: target.longitude,
      latitudeDelta: 0.04,
      longitudeDelta: 0.04,
    };
  }, [focusFirstBus, validBuses, myStop, hasHome, homeCoords, validStops]);

  const fitAll = useCallback(() => {
    if (!mapReady || !mapRef.current || allPoints.length === 0) return;
    if (allPoints.length === 1) {
      mapRef.current.animateCamera({ center: allPoints[0], zoom: 15 }, { duration: 400 });
      return;
    }
    mapRef.current.fitToCoordinates(allPoints, {
      edgePadding: { top: 64, right: 48, bottom: 72, left: 48 },
      animated: true,
    });
  }, [mapReady, allPoints]);

  const focusPoint = useCallback(
    (lat: number, lng: number, zoom = 15.5) => {
      if (!mapReady || !isValidCoord(lat, lng)) return;
      mapRef.current?.animateCamera({ center: { latitude: lat, longitude: lng }, zoom }, { duration: 400 });
    },
    [mapReady]
  );

  const focusBus = useCallback(() => {
    if (!mapReady || !validBuses[0]) return;
    mapRef.current?.animateCamera(
      { center: { latitude: validBuses[0].latitude, longitude: validBuses[0].longitude }, zoom: 15.5 },
      { duration: 400 }
    );
  }, [mapReady, validBuses]);

  useImperativeHandle(ref, () => ({ focusPoint, fitAll, focusBus }), [focusPoint, fitAll, focusBus]);

  useEffect(() => {
    if (!mapReady || hasAutoFittedRef.current || allPoints.length === 0) return;
    const t = setTimeout(() => {
      if (focusFirstBus && validBuses[0]) {
        focusBus();
      } else {
        fitAll();
      }
      hasAutoFittedRef.current = true;
    }, 300);
    return () => clearTimeout(t);
  }, [mapReady, allPoints.length, focusFirstBus, validBuses, fitAll, focusBus]);

  const lineColor = routeColor && /^#[0-9a-fA-F]{3,8}$/.test(routeColor) ? routeColor : colors.primary;

  return (
    <View style={[styles.wrap, { backgroundColor: colors.subtle }, style]}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={styles.map}
        initialRegion={initialRegion}
        customMapStyle={isDark ? DARK_MAP_STYLE : LIGHT_MAP_STYLE}
        showsCompass
        showsMyLocationButton={false}
        toolbarEnabled={false}
        moveOnMarkerPress={false}
        minZoomLevel={4}
        maxZoomLevel={20}
        onMapReady={() => setMapReady(true)}
        onPress={
          onMapPress
            ? (e) => {
                const coord = e.nativeEvent?.coordinate;
                if (coord && isValidCoord(coord.latitude, coord.longitude)) {
                  onMapPress({ latitude: coord.latitude, longitude: coord.longitude });
                }
              }
            : undefined
        }
      >
        {routeLine.length >= 2 ? (
          <>
            <Polyline
              coordinates={routeLine}
              strokeColor={isDark ? "#0a0a0c" : "#ffffff"}
              strokeWidth={8}
              lineCap="round"
              lineJoin="round"
              zIndex={1}
            />
            <Polyline
              coordinates={routeLine}
              strokeColor={lineColor}
              strokeWidth={5}
              lineCap="round"
              lineJoin="round"
              zIndex={2}
            />
          </>
        ) : null}

        {walkLine.length >= 2 ? (
          <Polyline
            coordinates={walkLine}
            strokeColor="#10b981"
            strokeWidth={4}
            lineDashPattern={[8, 6]}
            lineCap="round"
            lineJoin="round"
            zIndex={3}
          />
        ) : null}

        {validStops.map((stop) => {
          const isSpecial = Boolean(stop.isMine || stop.isCurrent);
          return (
            <StableMarker
              key={`stop-${stop.id}`}
              coordinate={{ latitude: stop.latitude, longitude: stop.longitude }}
              zIndex={isSpecial ? 6 : 4}
              renderKey={`${isDark}-${isSpecial}-${stop.isCurrent}-${stop.passed}-${stop.badgeText ?? ""}-${lineColor}`}
              onPress={() => onStopPress?.(stop)}
            >
              <View style={styles.stopMarkerWrap}>
                {isSpecial ? (
                  <View
                    style={[
                      styles.specialStopPin,
                      {
                        backgroundColor: stop.isCurrent ? colors.success : colors.primary,
                        borderColor: "#ffffff",
                      },
                    ]}
                  >
                    <MapPin size={15} color="#ffffff" strokeWidth={2.5} />
                  </View>
                ) : (
                  <View
                    style={[
                      styles.stopDot,
                      {
                        borderColor: stop.passed ? colors.mutedForeground : lineColor,
                        backgroundColor: stop.passed ? colors.subtle : "#ffffff",
                      },
                    ]}
                  />
                )}
                {stop.badgeText ? (
                  <View style={[styles.stopBadge, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Text style={[styles.stopBadgeText, { color: colors.foreground }]}>{stop.badgeText}</Text>
                  </View>
                ) : null}
              </View>
            </StableMarker>
          );
        })}

        {hasHome && homeCoords ? (
          <StableMarker
            coordinate={{ latitude: homeCoords.latitude, longitude: homeCoords.longitude }}
            zIndex={5}
            renderKey={`home-${isDark}`}
          >
            <View style={[styles.roundPin, { backgroundColor: "#0f172a", borderColor: "#ffffff" }]}>
              <Home size={14} color="#ffffff" strokeWidth={2.4} />
            </View>
          </StableMarker>
        ) : null}

        {hasUser && userCoords ? (
          <StableMarker
            coordinate={{ latitude: userCoords.latitude, longitude: userCoords.longitude }}
            zIndex={7}
            renderKey={`user-${isDark}`}
          >
            <View style={[styles.userHalo, { backgroundColor: "rgba(37, 99, 235, 0.22)" }]}>
              <View style={styles.userCore}>
                <Navigation size={11} color="#ffffff" strokeWidth={2.6} />
              </View>
            </View>
          </StableMarker>
        ) : null}

        {validHalts.map((h) => (
          <StableMarker
            key={`halt-${h.id}`}
            coordinate={{ latitude: h.latitude, longitude: h.longitude }}
            zIndex={8}
            renderKey={`halt-${h.id}-${h.label}-${isDark}`}
          >
            <View style={[styles.haltPin, { backgroundColor: colors.warning, borderColor: "#ffffff" }]}>
              <Text style={styles.haltText} numberOfLines={1}>
                Wait: {h.label}
              </Text>
            </View>
          </StableMarker>
        ))}

        {validBuses.map((bus) => {
          const isStale = bus.stale || (typeof bus.ageSeconds === "number" && bus.ageSeconds > 180);
          return (
            <StableMarker
              key={`bus-${bus.id}`}
              coordinate={{ latitude: bus.latitude, longitude: bus.longitude }}
              zIndex={10}
              renderKey={`bus-${bus.id}-${bus.label}-${isStale}-${isDark}`}
              onPress={() => onBusPress?.(bus)}
            >
              <View
                style={[
                  styles.busPill,
                  {
                    backgroundColor: isStale ? "#d97706" : colors.primary,
                    borderColor: "#ffffff",
                  },
                ]}
              >
                <BusFront size={14} color={isStale ? "#ffffff" : colors.primaryForeground} strokeWidth={2.4} />
                <Text
                  style={[
                    styles.busPillText,
                    { color: isStale ? "#ffffff" : colors.primaryForeground },
                  ]}
                  numberOfLines={1}
                >
                  {bus.label}
                </Text>
              </View>
            </StableMarker>
          );
        })}
      </MapView>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: "hidden" },
  map: { flex: 1 },
  stopMarkerWrap: { alignItems: "center", justifyContent: "center" },
  stopDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2.5,
  },
  specialStopPin: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  stopBadge: {
    marginTop: 2,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    borderWidth: 1,
  },
  stopBadgeText: { fontSize: 12, fontWeight: "700" },
  roundPin: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  userHalo: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  userCore: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#2563eb",
    borderWidth: 2,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  haltPin: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 2,
    maxWidth: 120,
  },
  haltText: { color: "#000000", fontSize: 12, fontWeight: "700" },
  busPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 2.5,
    shadowColor: "#000000",
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  busPillText: { fontSize: 12, fontWeight: "800" },
});
