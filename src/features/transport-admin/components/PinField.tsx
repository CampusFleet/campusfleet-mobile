/**
 * Map pin plus typed latitude / longitude and "Use my current position". The map and the fields stay in sync,
 * so the place can be set by tapping, dragging, typing, or standing there with the phone.
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import * as Location from "expo-location";
import { Crosshair } from "lucide-react-native";
import { Button, Field, Input } from "@/components/ui";
import { useTheme } from "@/lib/theme-context";
import { Row } from "./controls";
import { PinPickerMap } from "./PinPickerMap";
import type { LatLng, PinPickerProps } from "./pin-picker-shared";

export function PinField({
  value,
  onChange,
  onError,
  ...map
}: Omit<PinPickerProps, "onChange" | "value"> & {
  value: LatLng | null;
  onChange: (p: LatLng | null) => void;
  onError?: (message: string) => void;
}) {
  const { colors } = useTheme();
  const [lat, setLat] = useState(value ? String(value.latitude) : "");
  const [lng, setLng] = useState(value ? String(value.longitude) : "");
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    if (value) {
      setLat(String(value.latitude));
      setLng(String(value.longitude));
    }
  }, [value]);
  const typed = (la: string, ln: string) => {
    setLat(la);
    setLng(ln);
    const a = Number(la);
    const b = Number(ln);
    if (la.trim() && ln.trim() && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180) onChange({ latitude: a, longitude: b });
  };
  const here = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        onError?.("Allow location for CampusFleet Staff to use your position.");
        return;
      }
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      onChange({ latitude: Number(p.coords.latitude.toFixed(6)), longitude: Number(p.coords.longitude.toFixed(6)) });
    } catch {
      onError?.("Could not read your position. Try again outside or type it in.");
    } finally {
      setLocating(false);
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <PinPickerMap value={value} onChange={(p) => onChange(p)} {...map} />
      <Row>
        <View style={{ flex: 1 }}>
          <Field label="Latitude">
            <Input value={lat} onChangeText={(t) => typed(t, lng)} keyboardType="numbers-and-punctuation" placeholder="29.2209" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Longitude">
            <Input value={lng} onChangeText={(t) => typed(lat, t)} keyboardType="numbers-and-punctuation" placeholder="79.5144" />
          </Field>
        </View>
      </Row>
      <Button variant="secondary" label="Use my current position" loading={locating} icon={<Crosshair size={16} color={colors.foreground} />} onPress={here} />
    </View>
  );
}
