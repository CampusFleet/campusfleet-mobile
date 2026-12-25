/**
 * Rider / crew / admin map on every platform (iOS, Android): MapLibre with OpenFreeMap (light) or Carto (dark)
 * tiles; no Google Maps SDK. Offline it draws from the saved campus map (src/lib/offline-map.ts, useMapStyleUrl).
 * Road lines come from the platform /api/geo/directions (src/lib/directions.ts).
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef, type LngLatBounds } from "@maplibre/maplibre-react-native";
import { BusFront, Home, MapPin, Navigation } from "lucide-react-native";
import { fetchRoadPath, type LngLat } from "@/lib/directions";
import { useMapStyleUrl } from "@/lib/offline-map";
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

const isValidCoord = (lat?: number | null, lng?: number | null): lat is number =>
  typeof lat === "number" &&
  typeof lng === "number" &&
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  Math.abs(lat) <= 90 &&
  Math.abs(lng) <= 180;

function boundsOf(coords: LngLat[]): LngLatBounds | null {
  if (coords.length < 2) return null;
  let west = coords[0][0];
  let east = coords[0][0];
  let south = coords[0][1];
  let north = coords[0][1];
  for (const [lng, lat] of coords) {
    if (lng < west) west = lng;
    if (lng > east) east = lng;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
  }
  const padLng = Math.max(0.001, (east - west) * 0.05);
  const padLat = Math.max(0.001, (north - south) * 0.05);
  return [west - padLng, south - padLat, east + padLng, north + padLat];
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
  const mapStyle = useMapStyleUrl();
  const cameraRef = useRef<CameraRef | null>(null);
  const [roadCoords, setRoadCoords] = useState<LngLat[] | null>(null);
  const [walkCoords, setWalkCoords] = useState<LngLat[] | null>(null);
  const hasAutoFittedRef = useRef(false);
  // Android (maplibre-react-native #1618): a Marker tap also reaches Map onPress; ignore the map tap right after.
  const markerPressAt = useRef(0);
  const markerPressed = () => {
    markerPressAt.current = Date.now();
  };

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

  const fallbackRouteCoords = useMemo<LngLat[]>(
    () => validStops.map((s) => [s.longitude, s.latitude]),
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
      if (active) setRoadCoords(res?.coordinates ?? null);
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
      if (active) setWalkCoords(res?.coordinates ?? null);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkKey]);

  const allPoints = useMemo<LngLat[]>(() => {
    const pts: LngLat[] = [];
    for (const c of roadCoords ?? fallbackRouteCoords) pts.push(c);
    for (const b of validBuses) pts.push([b.longitude, b.latitude]);
    if (hasHome && homeCoords) pts.push([homeCoords.longitude, homeCoords.latitude]);
    if (hasUser && userCoords) pts.push([userCoords.longitude, userCoords.latitude]);
    for (const h of validHalts) pts.push([h.longitude, h.latitude]);
    return pts;
  }, [roadCoords, fallbackRouteCoords, validBuses, hasHome, homeCoords, hasUser, userCoords, validHalts]);

  const initialCenter = useMemo<LngLat>(() => {
    if (focusFirstBus && validBuses[0]) return [validBuses[0].longitude, validBuses[0].latitude];
    if (validBuses[0]) return [validBuses[0].longitude, validBuses[0].latitude];
    if (myStop) return [myStop.longitude, myStop.latitude];
    if (hasHome && homeCoords) return [homeCoords.longitude, homeCoords.latitude];
    if (validStops[0]) return [validStops[0].longitude, validStops[0].latitude];
    return [79.514496, 29.220936];
  }, [focusFirstBus, validBuses, myStop, hasHome, homeCoords, validStops]);

  const fitAll = useCallback(() => {
    const b = boundsOf(allPoints);
    if (b) {
      cameraRef.current?.fitBounds(b, {
        padding: { top: 48, right: 48, bottom: 56, left: 48 },
        duration: 450,
      });
    } else if (allPoints[0]) {
      cameraRef.current?.easeTo({ center: allPoints[0], zoom: 15, duration: 400 });
    }
  }, [allPoints]);

  const focusPoint = useCallback((lat: number, lng: number, zoom = 15.5) => {
    if (!isValidCoord(lat, lng)) return;
    cameraRef.current?.easeTo({ center: [lng, lat], zoom, duration: 400 });
  }, []);

  const focusBus = useCallback(() => {
    if (validBuses[0]) {
      cameraRef.current?.easeTo({
        center: [validBuses[0].longitude, validBuses[0].latitude],
        zoom: 15.5,
        duration: 400,
      });
    }
  }, [validBuses]);

  useImperativeHandle(ref, () => ({ focusPoint, fitAll, focusBus }), [focusPoint, fitAll, focusBus]);

  useEffect(() => {
    if (hasAutoFittedRef.current) return;
    if (allPoints.length === 0) return;
    const t = setTimeout(() => {
      if (focusFirstBus && validBuses[0]) {
        focusBus();
      } else {
        fitAll();
      }
      hasAutoFittedRef.current = true;
    }, 350);
    return () => clearTimeout(t);
  }, [allPoints.length, focusFirstBus, validBuses, fitAll, focusBus]);

  const lineColor = routeColor && /^#[0-9a-fA-F]{3,8}$/.test(routeColor) ? routeColor : colors.primary;

  const routeGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    const line = roadCoords ?? fallbackRouteCoords;
    return {
      type: "FeatureCollection",
      features:
        line.length >= 2
          ? [
              {
                type: "Feature",
                properties: {},
                geometry: { type: "LineString", coordinates: line },
              },
            ]
          : [],
    };
  }, [roadCoords, fallbackRouteCoords]);

  const walkGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    const line: LngLat[] =
      walkCoords ??
      (hasHome && homeCoords && myStop
        ? [
            [homeCoords.longitude, homeCoords.latitude],
            [myStop.longitude, myStop.latitude],
          ]
        : []);
    return {
      type: "FeatureCollection",
      features:
        line.length >= 2
          ? [
              {
                type: "Feature",
                properties: {},
                geometry: { type: "LineString", coordinates: line },
              },
            ]
          : [],
    };
  }, [walkCoords, hasHome, homeCoords, myStop]);

  return (
    <View style={[styles.wrap, { backgroundColor: colors.subtle }, style]}>
      <Map
        style={styles.map}
        mapStyle={mapStyle}
        attribution
        attributionPosition={{ bottom: 8, left: 8 }}
        logo={false}
        compass
        compassPosition={{ top: 12, left: 12 }}
        onPress={
          onMapPress
            ? (e) => {
                if (Date.now() - markerPressAt.current < 400) return;
                const lngLat = e.nativeEvent?.lngLat;
                if (Array.isArray(lngLat) && lngLat.length === 2) {
                  onMapPress({ latitude: lngLat[1], longitude: lngLat[0] });
                }
              }
            : undefined
        }
      >
        <Camera
          ref={cameraRef}
          initialViewState={{ center: initialCenter, zoom: 13.5 }}
          minZoom={4}
          maxZoom={18.5}
        />

        {routeGeoJson.features.length > 0 ? (
          <GeoJSONSource id="cf-route-source" data={routeGeoJson}>
            <Layer
              id="cf-route-casing"
              type="line"
              paint={{
                "line-color": isDark ? "#0a0a0c" : "#ffffff",
                "line-width": 8,
                "line-opacity": 0.9,
              }}
              layout={{ "line-cap": "round", "line-join": "round" }}
            />
            <Layer
              id="cf-route-line"
              type="line"
              paint={{
                "line-color": lineColor,
                "line-width": 5,
                "line-opacity": 0.95,
              }}
              layout={{ "line-cap": "round", "line-join": "round" }}
            />
          </GeoJSONSource>
        ) : null}

        {walkGeoJson.features.length > 0 ? (
          <GeoJSONSource id="cf-walk-source" data={walkGeoJson}>
            <Layer
              id="cf-walk-line"
              type="line"
              paint={{
                "line-color": "#10b981",
                "line-width": 4,
                "line-dasharray": [2, 2],
                "line-opacity": 0.95,
              }}
              layout={{ "line-cap": "round", "line-join": "round" }}
            />
          </GeoJSONSource>
        ) : null}

        {validStops.map((stop) => {
          const isSpecial = Boolean(stop.isMine || stop.isCurrent);
          return (
            <Marker
              key={`stop-${stop.id}`}
              id={`stop-${stop.id}`}
              lngLat={[stop.longitude, stop.latitude]}
              anchor="center"
              onPress={() => {
                markerPressed();
                onStopPress?.(stop);
              }}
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
            </Marker>
          );
        })}

        {hasHome && homeCoords ? (
          <Marker id="cf-home" lngLat={[homeCoords.longitude, homeCoords.latitude]} anchor="center">
            <View style={[styles.roundPin, { backgroundColor: "#0f172a", borderColor: "#ffffff" }]}>
              <Home size={14} color="#ffffff" strokeWidth={2.4} />
            </View>
          </Marker>
        ) : null}

        {hasUser && userCoords ? (
          <Marker id="cf-user" lngLat={[userCoords.longitude, userCoords.latitude]} anchor="center">
            <View style={[styles.userHalo, { backgroundColor: "rgba(37, 99, 235, 0.22)" }]}>
              <View style={styles.userCore}>
                <Navigation size={11} color="#ffffff" strokeWidth={2.6} />
              </View>
            </View>
          </Marker>
        ) : null}

        {validHalts.map((h) => (
          <Marker key={`halt-${h.id}`} id={`halt-${h.id}`} lngLat={[h.longitude, h.latitude]} anchor="center">
            <View style={[styles.haltPin, { backgroundColor: colors.warning, borderColor: "#ffffff" }]}>
              <Text style={styles.haltText} numberOfLines={1}>
                Wait: {h.label}
              </Text>
            </View>
          </Marker>
        ))}

        {validBuses.map((bus) => {
          const isStale = bus.stale || (typeof bus.ageSeconds === "number" && bus.ageSeconds > 180);
          return (
            <Marker
              key={`bus-${bus.id}`}
              id={`bus-${bus.id}`}
              lngLat={[bus.longitude, bus.latitude]}
              anchor="center"
              onPress={() => {
                markerPressed();
                onBusPress?.(bus);
              }}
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
            </Marker>
          );
        })}
      </Map>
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
