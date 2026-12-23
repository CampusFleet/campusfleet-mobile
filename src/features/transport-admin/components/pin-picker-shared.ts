import type { StyleProp, ViewStyle } from "react-native";

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface PinPickerProps {
  value: LatLng | null;
  onChange: (p: LatLng) => void;
  /** Area radius in metres (draws a circle around the pin). */
  radiusM?: number;
  /** Fixed reference point, e.g. the campus gate. */
  reference?: (LatLng & { label: string }) | null;
  /** Other points for context, e.g. the route's other stops. */
  others?: Array<LatLng & { id: string; label: string }>;
  style?: StyleProp<ViewStyle>;
  height?: number;
}

/** Ring of [lng, lat] points approximating a circle (for map fill layers). */
export function circlePolygon(center: LatLng, radiusM: number, steps = 48): [number, number][] {
  const out: [number, number][] = [];
  const latR = radiusM / 111_320;
  const lngR = radiusM / (111_320 * Math.cos((center.latitude * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    out.push([center.longitude + lngR * Math.cos(a), center.latitude + latR * Math.sin(a)]);
  }
  return out;
}

/** About 150 m north of a point: where a new campus parking area starts (near the gate, not on it). */
export const PARKING_START_OFFSET_DEG = 0.00135;
