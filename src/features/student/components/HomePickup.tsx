/**
 * Home location and pickup stop (web: onboarding/HomePickupSection), used by onboarding and Account.
 * Search an address (GET /api/geo/geocode), use GPS, or tap the map to drop the pin (the phone version of the
 * web's draggable pin). Stops, zone and fee come from GET /api/students/pickup-options; the server re-checks the
 * choice on save. A stop with no route cannot be chosen; a stop with no zone fee shows "Fee not set".
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Location from "expo-location";
import { Crosshair, MapPin, Search } from "lucide-react-native";
import { Alert, Button, Card, Field, Input, Skeleton } from "@/components/ui";
import { TransitMap, type TransitMapStop } from "@/components/TransitMap";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { CardHeader, ChoiceList } from "@/features/shared/ui";
import { geocode, reverseGeocode } from "../api";
import type { GeoSuggestion, PickupOption } from "../schemas";

export interface HomeValue {
  latitude: number;
  longitude: number;
  address: string;
}

export function HomePickup({
  title,
  home,
  stopId,
  campus,
  options,
  loadingOptions,
  outOfServiceArea,
  onHome,
  onStop,
  showErrors,
}: {
  title: string;
  home: HomeValue | null;
  stopId: string;
  campus: { latitude: number; longitude: number } | null;
  options: PickupOption[];
  loadingOptions: boolean;
  outOfServiceArea: boolean;
  onHome: (h: HomeValue) => void;
  onStop: (id: string) => void;
  showErrors: boolean;
}) {
  const { colors } = useTheme();
  const [query, setQuery] = useState(home?.address || "");
  const [suggestions, setSuggestions] = useState<GeoSuggestion[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const typed = useRef(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!typed.current && home?.address) setQuery(home.address);
  }, [home?.address]);

  const search = (text: string) => {
    typed.current = true;
    setQuery(text);
    setNotice(null);
    if (debounce.current) clearTimeout(debounce.current);
    if (text.trim().length < 3) return setSuggestions([]);
    debounce.current = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await geocode(text.trim());
        setSuggestions(r.list);
        if (!r.list.length) setNotice("No match. Add your area or city, or tap your home on the map.");
        else if (r.fuzzy) setNotice("No exact match. Did you mean one of these?");
      } catch {
        setNotice("Address search is not available. Use GPS or the map.");
      } finally {
        setSearching(false);
      }
    }, 350);
  };

  const place = async (lat: number, lng: number, fallback: string) => {
    const address = (await reverseGeocode(lat, lng)) || fallback;
    typed.current = false;
    setQuery(address);
    setSuggestions([]);
    onHome({ latitude: lat, longitude: lng, address });
  };

  const gps = async () => {
    setLocating(true);
    setNotice(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error("Location permission denied. Search your address instead.");
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      await place(p.coords.latitude, p.coords.longitude, query);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not get your location. Search your address instead.");
    } finally {
      setLocating(false);
    }
  };

  const mapStops = useMemo<TransitMapStop[]>(
    () => options.filter((o) => o.routeId).map((o) => ({ id: o.stopId, name: o.name, latitude: o.latitude, longitude: o.longitude, isMine: o.stopId === stopId })),
    [options, stopId]
  );

  return (
    <Card>
      <CardHeader icon={<MapPin size={20} color={colors.primary} />} title={title} subtitle="We suggest the nearest stop on a bus route" />
      <Field label="Home address" error={showErrors && !home ? "Choose your home location" : showErrors && home && home.address.trim().length < 3 ? "Add your home address" : null}>
        <View>
          <Input
            value={query}
            onChangeText={search}
            placeholder="House, street, area, city"
            autoComplete="street-address"
            returnKeyType="search"
            accessibilityLabel="Home address"
            style={{ paddingLeft: 38 }}
          />
          <View style={styles.searchIcon} pointerEvents="none">
            <Search size={16} color={colors.mutedForeground} />
          </View>
        </View>
      </Field>
      {suggestions.length ? (
        <View style={[styles.suggest, { borderColor: colors.border, backgroundColor: colors.card }]}>
          {suggestions.map((s, i) => (
            <Pressable
              key={`${s.latitude},${s.longitude},${i}`}
              accessibilityRole="button"
              onPress={() => {
                typed.current = false;
                setSuggestions([]);
                setNotice(null);
                setQuery(s.formattedAddress);
                onHome({ latitude: s.latitude, longitude: s.longitude, address: s.formattedAddress });
              }}
              style={({ pressed }) => [styles.suggestRow, { backgroundColor: pressed ? colors.subtle : "transparent" }]}
            >
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                {s.mainText || s.formattedAddress}
              </Text>
              {s.secondaryText ? (
                <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                  {s.secondaryText}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      {searching || notice ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{searching ? "Searching…" : notice}</Text> : null}
      <View style={styles.row}>
        <Button variant="secondary" label="Use my location" icon={<Crosshair size={16} color={colors.foreground} />} loading={locating} onPress={() => void gps()} />
        {!home && campus ? <Button variant="ghost" label="Pick on map" icon={<MapPin size={16} color={colors.primary} />} onPress={() => void place(campus.latitude, campus.longitude, "")} /> : null}
      </View>
      {home ? (
        <>
          <View style={[styles.map, { borderColor: colors.border }]}>
            <TransitMap
              style={styles.fill}
              homeCoords={{ latitude: home.latitude, longitude: home.longitude }}
              stops={mapStops}
              onMapPress={(c) => void place(c.latitude, c.longitude, home.address)}
            />
          </View>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Pin in the wrong place? Tap your exact gate on the map, or search the address again.</Text>
          {outOfServiceArea && !loadingOptions ? <Alert tone="warning">Your home is far from every bus stop. Pick the stop you can reach each day.</Alert> : null}
          <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Pickup stop</Text>
          {loadingOptions && options.length === 0 ? (
            <Skeleton lines={3} height={56} />
          ) : options.length === 0 ? (
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>No stops found near this location.</Text>
          ) : (
            <ChoiceList
              label="Pickup stop"
              value={stopId}
              onChange={onStop}
              options={options.map((o) => ({
                value: o.stopId,
                title: o.name,
                subtitle: [
                  `${o.distanceKm < 1 ? `${Math.round(o.distanceKm * 1000)} m` : `${o.distanceKm.toFixed(1)} km`} · ${o.walkMins} min walk`,
                  o.routeName || (o.routeId ? null : "No bus route yet"),
                  o.zoneName ? `Zone ${o.zoneName}` : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
                right: o.semesterFee != null ? `₹${o.semesterFee.toLocaleString("en-IN")}` : "Fee not set",
                disabled: !o.routeId,
              }))}
            />
          )}
          {showErrors && !stopId ? <Text style={[TYPE.labelStrong, { color: colors.danger }]}>Choose a pickup stop</Text> : null}
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  map: { height: 260, borderRadius: RADII.card, overflow: "hidden", borderWidth: 1 },
  searchIcon: { position: "absolute", left: 12, top: 0, bottom: 0, justifyContent: "center" },
  suggest: { borderWidth: 1, borderRadius: RADII.control, overflow: "hidden" },
  suggestRow: { minHeight: 48, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, justifyContent: "center" },
});
