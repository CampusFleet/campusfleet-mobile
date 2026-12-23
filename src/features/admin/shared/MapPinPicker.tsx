/**
 * Tap the map to drop a pin (campus gate, new stop). Also "Use my location" and exact latitude / longitude
 * fields, so the pin can be set precisely on a small screen. Uses the app's TransitMap (MapLibre on iOS,
 * Google Maps on Android).
 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import * as Location from "expo-location";
import { LocateFixed } from "lucide-react-native";
import { Alert, Button, Field, Input } from "@/components/ui";
import { TransitMap, type TransitMapHandle } from "@/components/TransitMap";
import { RADII, SPACING } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { Muted } from "./ui";

export interface LatLng {
  latitude: number;
  longitude: number;
}

const valid = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

export function MapPinPicker({ value, onChange, label = "Pin", height = 260 }: { value: LatLng | null; onChange: (v: LatLng) => void; label?: string; height?: number }) {
  const { colors } = useTheme();
  const map = useRef<TransitMapHandle | null>(null);
  const [lat, setLat] = useState(value ? value.latitude.toFixed(6) : "");
  const [lng, setLng] = useState(value ? value.longitude.toFixed(6) : "");
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!value) return;
    setLat(value.latitude.toFixed(6));
    setLng(value.longitude.toFixed(6));
  }, [value?.latitude, value?.longitude]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (v: LatLng, focus = false) => {
    onChange(v);
    if (focus) map.current?.focusPoint(v.latitude, v.longitude, 16);
  };

  const typed = (nextLat: string, nextLng: string) => {
    setLat(nextLat);
    setLng(nextLng);
    const a = Number(nextLat);
    const b = Number(nextLng);
    if (nextLat.trim() && nextLng.trim() && valid(a, b)) set({ latitude: a, longitude: b }, true);
  };

  const useMine = async () => {
    setError(null);
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        setError("Location access is off. Tap the map instead, or allow location in the phone settings.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      set({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }, true);
    } catch {
      setError("Could not read your location. Tap the map instead.");
    } finally {
      setLocating(false);
    }
  };

  return (
    <View style={{ gap: SPACING.sm }}>
      <View style={{ height, borderRadius: RADII.card, overflow: "hidden", borderWidth: 1, borderColor: colors.border }}>
        <TransitMap
          ref={map}
          style={{ flex: 1 }}
          stops={value ? [{ id: "pin", name: label, latitude: value.latitude, longitude: value.longitude, isMine: true }] : []}
          onMapPress={(c) => set(c)}
        />
      </View>
      <Muted>Tap the map to move the pin, or type the exact position.</Muted>
      <Button variant="secondary" label="Use my location" loading={locating} icon={<LocateFixed size={16} color={colors.foreground} />} onPress={useMine} />
      <View style={{ flexDirection: "row", gap: SPACING.sm }}>
        <View style={{ flex: 1 }}>
          <Field label="Latitude">
            <Input value={lat} onChangeText={(v) => typed(v, lng)} keyboardType="numbers-and-punctuation" accessibilityLabel="Latitude" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Longitude">
            <Input value={lng} onChangeText={(v) => typed(lat, v)} keyboardType="numbers-and-punctuation" accessibilityLabel="Longitude" />
          </Field>
        </View>
      </View>
      {error ? <Alert tone="warning">{error}</Alert> : null}
    </View>
  );
}
