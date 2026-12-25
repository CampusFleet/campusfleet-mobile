/**
 * Maps are MapLibre on every platform: no react-native-maps / Google Maps SDK, no Android-only map files, no
 * Google Maps key in config or CI. TransitMap: bus marker updates, stop presses, map taps (with the Android
 * marker-tap guard, maplibre-react-native #1618) and the offline style switch.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

const mockMapProps: any[] = [];
const mockSavedPacks: any[] = [];
jest.mock("@maplibre/maplibre-react-native", () => {
  const React = require("react");
  const { Pressable, View } = require("react-native");
  const Map = (props: any) => {
    mockMapProps.push(props);
    return React.createElement(Pressable, { testID: "map", onPress: () => props.onPress?.({ nativeEvent: { lngLat: [79.5, 29.2] } }) }, props.children);
  };
  const Marker = (props: any) => React.createElement(Pressable, { testID: props.id, onPress: props.onPress, accessibilityHint: props.lngLat.join(",") }, props.children);
  const Camera = () => null;
  const Pass = ({ children }: any) => React.createElement(View, null, children);
  return {
    Map,
    Marker,
    Camera,
    GeoJSONSource: Pass,
    Layer: () => null,
    ViewAnnotation: Marker,
    OfflineManager: { getPacks: jest.fn(async () => mockSavedPacks), setTileCountLimit: jest.fn() },
  };
});
jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
jest.mock("@/lib/directions", () => ({ fetchRoadPath: jest.fn(async () => null) }));
jest.mock("@/lib/theme-context", () => ({
  useTheme: () => ({ isDark: true, colors: { primary: "#6d28d9", subtle: "#111", success: "#0a0", mutedForeground: "#999", card: "#000", border: "#333", foreground: "#fff", warning: "#fa0", primaryForeground: "#fff" } }),
}));

const ROOT = join(__dirname, "..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

describe("no Google Maps SDK", () => {
  it("has no react-native-maps dependency, Android-only map files or Google Maps key", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(pkg.dependencies["react-native-maps"]).toBeUndefined();
    expect(pkg.dependencies["@maplibre/maplibre-react-native"]).toBeDefined();
    const src = walk(join(ROOT, "src"));
    expect(src.filter((f) => /Map[^/]*\.android\.tsx$/.test(f))).toEqual([]);
    expect(src.filter((f) => /\.(ts|tsx)$/.test(f) && readFileSync(f, "utf8").includes("react-native-maps"))).toEqual([]);
    for (const f of ["app.json", "scripts/ci-native-config.mjs", ".github/workflows/verify.yml", ".github/workflows/build-mobile.yml"]) {
      if (existsSync(join(ROOT, f))) expect(readFileSync(join(ROOT, f), "utf8")).not.toMatch(/GOOGLE_MAPS|react-native-maps/);
    }
  });
});

describe("TransitMap (MapLibre)", () => {
  const { TransitMap } = require("@/components/TransitMap");
  const stops = [
    { id: "a", name: "Gate", latitude: 29.22, longitude: 79.51 },
    { id: "b", name: "Market", latitude: 29.25, longitude: 79.55 },
  ];

  beforeEach(() => {
    mockMapProps.length = 0;
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  it("moves the bus marker when its position updates", async () => {
    const bus = { id: 7, label: "Bus 7", latitude: 29.23, longitude: 79.52 };
    const view = await render(<TransitMap stops={stops} buses={[bus]} />);
    expect(screen.getByTestId("bus-7").props.accessibilityHint).toBe("79.52,29.23");
    await view.rerender(<TransitMap stops={stops} buses={[{ ...bus, latitude: 29.24, longitude: 79.53 }]} />);
    expect(screen.getByTestId("bus-7").props.accessibilityHint).toBe("79.53,29.24");
    expect(screen.getByTestId("stop-a")).toBeTruthy();
    expect(screen.getByTestId("stop-b")).toBeTruthy();
  });

  it("calls onMapPress for a map tap but not for the tap that hit a stop marker", async () => {
    const onMapPress = jest.fn();
    const onStopPress = jest.fn();
    await render(<TransitMap stops={stops} onMapPress={onMapPress} onStopPress={onStopPress} />);
    await fireEvent.press(screen.getByTestId("stop-a"));
    // Android delivers the same tap to the map right after the marker.
    mockMapProps[mockMapProps.length - 1].onPress({ nativeEvent: { lngLat: [79.51, 29.22] } });
    expect(onStopPress).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
    expect(onMapPress).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    mockMapProps[mockMapProps.length - 1].onPress({ nativeEvent: { lngLat: [79.6, 29.3] } });
    expect(onMapPress).toHaveBeenCalledWith({ latitude: 29.3, longitude: 79.6 });
  });

  it("uses the theme style online (dark: Carto)", async () => {
    await render(<TransitMap stops={stops} />);
    expect(mockMapProps[mockMapProps.length - 1].mapStyle).toBe("https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json");
  });

  it("draws from the saved campus map (light OpenFreeMap style) when offline", async () => {
    const { onlineManager } = require("@tanstack/react-query");
    mockSavedPacks.push({
      id: "p1",
      bounds: [79.4, 29.1, 79.7, 29.4],
      metadata: { app: "campusfleet-campus-map", v: 1, campusId: "c1", campusName: "Main", minZoom: 10, maxZoom: 15, styleUrl: "x", downloadedAt: "2027-01-01T00:00:00Z" },
      status: async () => ({ state: "complete", percentage: 100, completedResourceSize: 1, completedTileCount: 1 }),
    });
    onlineManager.setOnline(false);
    try {
      await require("@/lib/offline-map").loadOfflineMapStatus();
      await render(<TransitMap stops={stops} />);
      expect(mockMapProps[mockMapProps.length - 1].mapStyle).toBe("https://tiles.openfreemap.org/styles/liberty");
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
