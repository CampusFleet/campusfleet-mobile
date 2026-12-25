/**
 * Offline campus map (src/lib/offline-map.ts, src/features/shared/offline-map-area.ts): bounds from the campus and
 * its stops, OpenFreeMap's per-download caps (3,000 tiles, 50 MB), the monthly refresh rule, and the pack
 * lifecycle against a mocked MapLibre OfflineManager.
 */
type Listener = (pack: unknown, status: unknown) => void;

const mockPacks: any[] = [];
const mockListeners: Record<string, { progress: Listener; error: Listener }> = {};
const mockNetwork = { type: "WIFI", isConnected: true, isInternetReachable: true };

const mockOfflineManager = {
  getPacks: jest.fn(async () => [...mockPacks]),
  createPack: jest.fn(),
  deletePack: jest.fn(async (id: string) => {
    const i = mockPacks.findIndex((p) => p.id === id);
    if (i >= 0) mockPacks.splice(i, 1);
  }),
  setTileCountLimit: jest.fn(),
  addListener: jest.fn(async (id: string, progress: Listener, error: Listener) => {
    mockListeners[id] = { progress, error };
  }),
  removeListener: jest.fn(),
};
// Shared object, so modules loaded with jest.isolateModules see the same mock.
jest.mock("@maplibre/maplibre-react-native", () => ({ OfflineManager: mockOfflineManager }));
jest.mock("expo-network", () => ({
  NetworkStateType: { WIFI: "WIFI", ETHERNET: "ETHERNET", CELLULAR: "CELLULAR" },
  getNetworkStateAsync: jest.fn(async () => mockNetwork),
}));
jest.mock("@/lib/theme-context", () => ({ useTheme: () => ({ isDark: false, colors: {} }) }));
jest.mock("@/api/client", () => ({ api: { get: jest.fn() } }));
jest.mock("@/features/shared/api", () => ({ useSessionUser: () => ({ data: null, isSuccess: false }) }));

const DAY = 24 * 60 * 60 * 1000;
// A campus near Haldwani (the app's default centre) with stops up to ~15 km away.
const CAMPUS = { latitude: 29.220936, longitude: 79.514496 };
const STOPS = [
  { latitude: 29.3, longitude: 79.55 },
  { latitude: 29.15, longitude: 79.45 },
  { latitude: 29.25, longitude: 79.6 },
];

function fakePack(id: string, meta: Record<string, unknown>, status: Partial<{ state: string; percentage: number; completedResourceSize: number }> = {}) {
  return {
    id,
    bounds: [79.4, 29.1, 79.7, 29.4],
    metadata: meta,
    status: jest.fn(async () => ({
      id,
      state: "complete",
      percentage: 100,
      completedResourceCount: 10,
      completedResourceSize: 12 * 1024 * 1024,
      completedTileCount: 300,
      completedTileSize: 10 * 1024 * 1024,
      requiredResourceCount: 10,
      ...status,
    })),
    pause: jest.fn(async () => {}),
    resume: jest.fn(async () => {}),
  };
}

function ourMeta(downloadedAt: string, campusId = "c1") {
  return { app: "campusfleet-campus-map", v: 1, campusId, campusName: "Main campus", minZoom: 10, maxZoom: 15, styleUrl: "x", downloadedAt };
}

function load() {
  let mod: typeof import("@/lib/offline-map");
  jest.isolateModules(() => {
    mod = require("@/lib/offline-map");
  });
  return mod!;
}

const OfflineManager = mockOfflineManager;

beforeEach(() => {
  mockPacks.length = 0;
  for (const k of Object.keys(mockListeners)) delete mockListeners[k];
  mockNetwork.type = "WIFI";
  jest.clearAllMocks();
});

describe("areaBounds", () => {
  const { areaBounds, OFFLINE_MAP } = load();

  it("covers the campus and every stop plus a 2 km margin", () => {
    const b = areaBounds(CAMPUS, STOPS)!;
    const [west, south, east, north] = b;
    for (const p of [CAMPUS, ...STOPS]) {
      expect(p.longitude).toBeGreaterThan(west);
      expect(p.longitude).toBeLessThan(east);
      expect(p.latitude).toBeGreaterThan(south);
      expect(p.latitude).toBeLessThan(north);
    }
    // 2 km ≈ 0.018° of latitude.
    expect(north - 29.3).toBeCloseTo(OFFLINE_MAP.marginKm / 111.32, 4);
    expect(29.15 - south).toBeCloseTo(OFFLINE_MAP.marginKm / 111.32, 4);
    // Longitude margin is wider at this latitude (cos 29° ≈ 0.87).
    expect(west).toBeLessThan(79.45 - OFFLINE_MAP.marginKm / 111.32);
  });

  it("ignores invalid points and stops far from the campus", () => {
    const b = areaBounds(CAMPUS, [...STOPS, { latitude: 0, longitude: 0 }, { latitude: NaN, longitude: 79 }, { latitude: 28.6, longitude: 77.2 }])!;
    expect(b).toEqual(areaBounds(CAMPUS, STOPS));
  });

  it("uses the first stop when the campus has no position, and null without any point", () => {
    expect(areaBounds(null, [STOPS[0]])).not.toBeNull();
    expect(areaBounds(null, [])).toBeNull();
    expect(areaBounds({ latitude: 0, longitude: 0 }, [])).toBeNull();
  });
});

describe("tile count and size cap", () => {
  const { tileCount, planPack, isOverSizeCap, OFFLINE_MAP, areaBounds } = load();

  it("counts one tile per zoom for a tiny area and stops at the source's max zoom (14)", () => {
    const tiny: [number, number, number, number] = [79.5141, 29.2201, 79.5142, 29.2202];
    expect(tileCount(tiny, 10, 14)).toBe(5);
    expect(tileCount(tiny, 10, 15)).toBe(5);
    expect(tileCount(tiny, 10, 15, 15)).toBe(6);
  });

  it("plans zoom 10–15 for a normal campus area within 3,000 tiles and 50 MB", () => {
    const plan = planPack(areaBounds(CAMPUS, STOPS)!)!;
    expect(plan).toMatchObject({ minZoom: 10, maxZoom: 15 });
    expect(plan.tiles).toBeLessThanOrEqual(OFFLINE_MAP.maxTiles);
    expect(plan.estimatedBytes).toBeLessThanOrEqual(OFFLINE_MAP.maxBytes);
  });

  it("lowers the max zoom for a big area and refuses one that never fits", () => {
    // ~120 km × 120 km: too many zoom-14 tiles, fits at a lower max zoom.
    const big = planPack([79.0, 28.7, 80.2, 29.8]);
    expect(big).not.toBeNull();
    expect(big!.maxZoom).toBeLessThan(15);
    expect(big!.tiles).toBeLessThanOrEqual(OFFLINE_MAP.maxTiles);
    // A whole country does not fit even at zoom 12.
    expect(planPack([68, 8, 97, 35])).toBeNull();
  });

  it("flags a running download over 50 MB or 3,000 tiles", () => {
    expect(isOverSizeCap({ completedResourceSize: 49 * 1024 * 1024, completedTileCount: 2999 })).toBe(false);
    expect(isOverSizeCap({ completedResourceSize: 51 * 1024 * 1024, completedTileCount: 10 })).toBe(true);
    expect(isOverSizeCap({ completedResourceSize: 1, completedTileCount: 3001 })).toBe(true);
  });
});

describe("needsRefresh", () => {
  const { needsRefresh } = load();
  const now = Date.parse("2027-03-01T00:00:00Z");
  it("refreshes after 30 days, or when the date is unknown", () => {
    expect(needsRefresh(new Date(now - 29 * DAY).toISOString(), now)).toBe(false);
    expect(needsRefresh(new Date(now - 30 * DAY).toISOString(), now)).toBe(true);
    expect(needsRefresh(null, now)).toBe(true);
    expect(needsRefresh("not a date", now)).toBe(true);
  });
});

describe("campusAreaFrom", () => {
  const { campusAreaFrom } = require("@/features/shared/offline-map-area");
  const campuses = [
    { id: "c1", name: "Main campus", ...CAMPUS },
    { id: "c2", name: "Other", latitude: 28.6, longitude: 77.2 },
  ];
  const stops = [
    ...STOPS.map((s, i) => ({ id: `s${i}`, campusId: "c1", ...s })),
    { id: "x", campusId: "c2", latitude: 28.61, longitude: 77.21 },
  ];

  it("uses only the user's campus and its stops", () => {
    const { areaBounds } = load();
    const r = campusAreaFrom("c1", campuses, stops);
    expect(r.area).toEqual({ campusId: "c1", campusName: "Main campus", bounds: areaBounds(CAMPUS, STOPS) });
    expect(r.plan).not.toBeNull();
  });

  it("is null without a campus", () => {
    expect(campusAreaFrom(null, campuses, stops)).toBeNull();
    expect(campusAreaFrom("missing", campuses, stops)).toBeNull();
  });
});

describe("pack lifecycle (OfflineManager mocked)", () => {
  const area = () => ({ campusId: "c1", campusName: "Main campus", bounds: load().areaBounds(CAMPUS, STOPS)! });

  function createWith(status: Record<string, unknown>) {
    OfflineManager.createPack.mockImplementation(async (opts: any, progress: Listener, error: Listener) => {
      const pack = fakePack("new", opts.metadata, status as any);
      mockPacks.push(pack);
      mockListeners.new = { progress, error };
      return pack;
    });
  }

  it("downloads the light style for the campus bounds at zoom 10–15 with a 3,000 tile limit, then replaces the old pack", async () => {
    const m = load();
    mockPacks.push(fakePack("old", ourMeta("2027-01-01T00:00:00Z")));
    mockPacks.push(fakePack("someone-else", { app: "other" }));
    createWith({ state: "complete", percentage: 100, completedResourceSize: 9 * 1024 * 1024 });
    await m.downloadCampusMap(area());
    expect(OfflineManager.setTileCountLimit).toHaveBeenCalledWith(3000);
    const [opts] = OfflineManager.createPack.mock.calls[0];
    expect(opts).toMatchObject({ mapStyle: "https://tiles.openfreemap.org/styles/liberty", bounds: area().bounds, minZoom: 10, maxZoom: 15 });
    expect(opts.metadata).toMatchObject({ app: "campusfleet-campus-map", campusId: "c1" });
    expect(OfflineManager.deletePack).toHaveBeenCalledWith("old");
    expect(OfflineManager.deletePack).not.toHaveBeenCalledWith("someone-else");
    expect(m.getOfflineMapState()).toMatchObject({ phase: "ready", campusName: "Main campus", bytes: 9 * 1024 * 1024 });
  });

  it("reports progress and stops a download that grows past 50 MB", async () => {
    const m = load();
    createWith({ state: "active", percentage: 10, completedResourceSize: 1024 });
    const running = m.downloadCampusMap(area());
    await new Promise((r) => setTimeout(r, 0));
    const pack = mockPacks[0];
    mockListeners.new.progress(pack, { state: "active", percentage: 40, completedResourceSize: 5 * 1024 * 1024, completedTileCount: 100 });
    expect(m.getOfflineMapState()).toMatchObject({ phase: "downloading", percent: 40 });
    mockListeners.new.progress(pack, { state: "active", percentage: 80, completedResourceSize: 51 * 1024 * 1024, completedTileCount: 500 });
    await running;
    expect(pack.pause).toHaveBeenCalled();
    expect(OfflineManager.deletePack).toHaveBeenCalledWith("new");
    expect(m.getOfflineMapState()).toMatchObject({ phase: "error" });
  });

  it("deletes the saved map", async () => {
    const m = load();
    mockPacks.push(fakePack("old", ourMeta("2027-01-01T00:00:00Z")));
    await m.deleteCampusMap();
    expect(OfflineManager.deletePack).toHaveBeenCalledWith("old");
    expect(m.getOfflineMapState()).toEqual({ phase: "none" });
  });

  it("refreshes a 30-day-old map on Wi-Fi with the same area, not on mobile data or when recent", async () => {
    const now = Date.parse("2027-03-01T00:00:00Z");
    createWith({ state: "complete", percentage: 100 });

    let m = load();
    mockPacks.push(fakePack("recent", ourMeta(new Date(now - 10 * DAY).toISOString())));
    expect(await m.refreshCampusMapIfDue(now)).toBe(false);

    mockPacks.length = 0;
    m = load();
    mockPacks.push(fakePack("old", ourMeta(new Date(now - 31 * DAY).toISOString())));
    mockNetwork.type = "CELLULAR";
    expect(await m.refreshCampusMapIfDue(now)).toBe(false);
    expect(OfflineManager.createPack).not.toHaveBeenCalled();

    mockNetwork.type = "WIFI";
    expect(await m.refreshCampusMapIfDue(now)).toBe(true);
    expect(OfflineManager.createPack.mock.calls[0][0]).toMatchObject({ bounds: [79.4, 29.1, 79.7, 29.4], minZoom: 10 });
    expect(OfflineManager.deletePack).toHaveBeenCalledWith("old");
  });

  it("reads a saved map on load", async () => {
    const m = load();
    mockPacks.push(fakePack("old", ourMeta("2027-01-01T00:00:00Z")));
    await m.loadOfflineMapStatus();
    expect(m.getOfflineMapState()).toMatchObject({ phase: "ready", campusId: "c1", downloadedAt: "2027-01-01T00:00:00Z" });
  });
});
