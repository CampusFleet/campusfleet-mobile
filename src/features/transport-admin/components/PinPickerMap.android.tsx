/** Android version of PinPickerMap: Google Maps through react-native-maps (same as TransitMap.android.tsx). */
import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import MapView, { Circle, Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { useTheme } from "@/lib/theme-context";
import type { LatLng, PinPickerProps } from "./pin-picker-shared";

export type { PinPickerProps } from "./pin-picker-shared";

export function PinPickerMap({ value, onChange, radiusM, reference, others = [], style, height = 280 }: PinPickerProps) {
  const { colors } = useTheme();
  const mapRef = useRef<MapView | null>(null);
  const start = value ?? reference ?? others[0] ?? { latitude: 29.220936, longitude: 79.514496 };
  const set = (p: LatLng) => onChange({ latitude: Number(p.latitude.toFixed(6)), longitude: Number(p.longitude.toFixed(6)) });
  const first = useRef(true);
  useEffect(() => {
    if (!value) return;
    if (first.current) {
      first.current = false;
      return;
    }
    mapRef.current?.animateCamera({ center: value }, { duration: 250 });
  }, [value]);
  return (
    <View
      style={[styles.wrap, { height, borderColor: colors.border, backgroundColor: colors.subtle }, style]}
      accessibilityLabel="Map. Tap the map or drag the pin to place it. You can also type the position below."
    >
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        initialRegion={{ latitude: start.latitude, longitude: start.longitude, latitudeDelta: 0.008, longitudeDelta: 0.008 }}
        toolbarEnabled={false}
        showsMyLocationButton={false}
        onPress={(e) => set(e.nativeEvent.coordinate)}
      >
        {value && radiusM ? (
          <Circle center={value} radius={radiusM} strokeColor={colors.primary} strokeWidth={2} fillColor="rgba(124, 58, 237, 0.15)" />
        ) : null}
        {others.map((o) => (
          <Marker key={`o-${o.id}`} coordinate={o} title={o.label} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
            <View style={[styles.dot, { borderColor: colors.primary }]} />
          </Marker>
        ))}
        {reference ? (
          <Marker coordinate={reference} title={reference.label} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
            <View style={styles.refPin}>
              <Text style={styles.refText}>{reference.label}</Text>
            </View>
          </Marker>
        ) : null}
        {value ? <Marker coordinate={value} draggable onDragEnd={(e) => set(e.nativeEvent.coordinate)} pinColor="red" title="Drag to move" /> : null}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5, backgroundColor: "#ffffff" },
  refPin: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 2, borderColor: "#ffffff", backgroundColor: "#0f172a" },
  refText: { color: "#ffffff", fontSize: 12, fontWeight: "700" },
});
