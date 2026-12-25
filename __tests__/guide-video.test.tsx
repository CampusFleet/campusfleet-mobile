/// <reference types="jest" />
/**
 * "How the portal works" videos: GuideVideoCard (poster + play → expo-video, browser fallback without the native
 * module) and the one-time IntroVideoModal on portal homes (SecureStore + /api/guides seen state).
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

let mockNativeVideo: object | null = null;
let mockUser: { id: string; role: string } | null = { id: "u1", role: "driver" };
let mockMustAccept = false;
const mockStore: Record<string, string> = {};

jest.mock("expo", () => ({
  ...jest.requireActual("expo"),
  requireOptionalNativeModule: (name: string) => (name === "ExpoVideo" ? mockNativeVideo : null),
  useEventListener: jest.fn(),
}));
jest.mock("expo-video", () => {
  const { View } = jest.requireActual("react-native");
  return {
    useVideoPlayer: jest.fn(() => ({ play: jest.fn(), loop: true })),
    VideoView: (props: any) => <View testID="expo-video-view" accessibilityLabel={props.accessibilityLabel} />,
  };
});
// lucide-react-native ships ESM only (not transformed by jest-expo): stub every icon.
jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(() => Promise.resolve({ type: "opened" })) }));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore[k] ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    mockStore[k] = v;
  }),
}));
// Mutable copy of the generated data, so a test can add the "attendance" entry the next upload will publish.
jest.mock("@/features/shared/guideVideoData", () => {
  const actual = jest.requireActual("@/features/shared/guideVideoData");
  return { ...actual, GUIDE_VIDEO_DATA: { ...actual.GUIDE_VIDEO_DATA } };
});
jest.mock("@/api/client", () => ({ api: { get: jest.fn(), post: jest.fn(() => Promise.resolve({ success: true })) } }));
jest.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("@/features/shared/terms", () => ({ useTermsStatus: () => ({ data: { mustAccept: mockMustAccept } }) }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});

import * as WebBrowser from "expo-web-browser";
import { useVideoPlayer } from "expo-video";
import { api } from "@/api/client";
import { GuideVideoCard, GuideVideoSection } from "@/components/GuideVideoCard";
import { GUIDE_VIDEO_DATA } from "@/features/shared/guideVideoData";
import { GUIDE_VIDEO_VERSION, attendanceVideo, guideVideoFor, introVideoStoreKey, overviewVideo } from "@/features/shared/guideVideos";
const { IntroVideoModal, introVideoUnseen } = jest.requireActual("@/components/IntroVideoModal") as typeof import("@/components/IntroVideoModal");

const get = api.get as jest.Mock;
const post = api.post as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  mockNativeVideo = null;
  mockUser = { id: "u1", role: "driver" };
  mockMustAccept = false;
});

describe("GuideVideoCard", () => {
  const v = guideVideoFor("driver");
  it("shows the portrait poster and a labelled play button", async () => {
    await render(<GuideVideoCard video={v} />);
    expect(screen.getByTestId("guide-video-poster").props.source).toEqual({ uri: v.portrait.poster });
    expect(screen.getByRole("button", { name: new RegExp(`Play video: ${v.title}`) })).toBeTruthy();
    expect(screen.getByText(/Captions are in the video\./)).toBeTruthy();
  });
  it("plays in expo-video when the native module exists", async () => {
    mockNativeVideo = {};
    await render(<GuideVideoCard video={v} />);
    await fireEvent.press(screen.getByRole("button", { name: /Play video/ }));
    expect(screen.getByTestId("expo-video-view")).toBeTruthy();
    expect(useVideoPlayer).toHaveBeenCalledWith(v.portrait.url, expect.any(Function));
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });
  it("opens the portrait file in the browser on builds without expo-video", async () => {
    await render(<GuideVideoCard video={v} />);
    await fireEvent.press(screen.getByRole("button", { name: /Play video/ }));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(v.portrait.url);
    expect(screen.queryByTestId("expo-video-view")).toBeNull();
  });
  it("help section: the role's video and the overview", async () => {
    await render(<GuideVideoSection role="conductor" />);
    expect(screen.getByText("How the portal works")).toBeTruthy();
    expect(screen.getByText("Ek bus ka din: how all roles work together")).toBeTruthy();
    const posters = screen.getAllByTestId("guide-video-poster").map((p) => p.props.source.uri);
    expect(posters).toEqual([guideVideoFor("conductor").portrait.poster, overviewVideo.portrait.poster]);
  });
  it("help section: no attendance card while the data has no attendance video", async () => {
    expect(attendanceVideo()).toBeNull();
    await render(<GuideVideoSection role="transport_manager" />);
    expect(screen.queryByText("How attendance works")).toBeNull();
    expect(screen.getAllByTestId("guide-video-poster")).toHaveLength(2);
  });
  it("help section: third card “How attendance works” once the data has it", async () => {
    const data = GUIDE_VIDEO_DATA as Record<string, unknown>;
    const file = { url: "https://example.test/attendance-9x16.mp4", poster: "https://example.test/attendance-9x16.jpg", durationSec: 70 };
    data.attendance = { title: "How attendance works", landscape: file, portrait: file };
    try {
      await render(<GuideVideoSection role="conductor" />);
      expect(screen.getByText("How attendance works")).toBeTruthy();
      const posters = screen.getAllByTestId("guide-video-poster").map((p) => p.props.source.uri);
      expect(posters).toEqual([guideVideoFor("conductor").portrait.poster, overviewVideo.portrait.poster, file.poster]);
    } finally {
      delete data.attendance;
    }
  });
});

describe("IntroVideoModal", () => {
  const key = introVideoStoreKey("driver");
  it("unseen rule", () => {
    expect(introVideoUnseen(0)).toBe(true);
    expect(introVideoUnseen(undefined)).toBe(true);
    expect(introVideoUnseen(GUIDE_VIDEO_VERSION)).toBe(false);
    expect(key).toBe(`cf_intro_video_driver_v${GUIDE_VIDEO_VERSION}`);
  });
  it("shows when the account has not seen this version, and closing posts seen", async () => {
    get.mockResolvedValue({ success: true, seenVersion: 0 });
    await render(<IntroVideoModal role="driver" />);
    await waitFor(() => expect(screen.getByText("How the portal works")).toBeTruthy());
    expect(get).toHaveBeenCalledWith("/api/guides", { query: { role: "driver" } });
    await act(async () => {
      await fireEvent.press(screen.getByRole("button", { name: "Start using the portal" }));
    });
    expect(post).toHaveBeenCalledWith("/api/guides", { action: "seen", role: "driver", version: GUIDE_VIDEO_VERSION });
    expect(mockStore[key]).toBe("1");
    expect(screen.queryByText("How the portal works")).toBeNull();
  });
  it("the X closes it the same way", async () => {
    get.mockResolvedValue({ success: true, seenVersion: 0 });
    await render(<IntroVideoModal role="driver" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Close" })).toBeTruthy());
    await act(async () => {
      await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    });
    expect(post).toHaveBeenCalledWith("/api/guides", { action: "seen", role: "driver", version: GUIDE_VIDEO_VERSION });
  });
  it("hides when the account has seen it (and remembers on the phone)", async () => {
    get.mockResolvedValue({ success: true, seenVersion: GUIDE_VIDEO_VERSION });
    await render(<IntroVideoModal role="driver" />);
    await waitFor(() => expect(mockStore[key]).toBe("1"));
    expect(screen.queryByText("How the portal works")).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });
  it("hides without asking the server when the phone has seen it", async () => {
    mockStore[key] = "1";
    await render(<IntroVideoModal role="driver" />);
    await act(async () => {});
    expect(get).not.toHaveBeenCalled();
    expect(screen.queryByText("How the portal works")).toBeNull();
  });
  it("never shows another role's video", async () => {
    mockUser = { id: "u1", role: "conductor" };
    get.mockResolvedValue({ success: true, seenVersion: 0 });
    await render(<IntroVideoModal role="driver" />);
    await act(async () => {});
    expect(get).not.toHaveBeenCalled();
    expect(screen.queryByText("How the portal works")).toBeNull();
  });
  it("waits while the Terms dialog is up", async () => {
    mockMustAccept = true;
    get.mockResolvedValue({ success: true, seenVersion: 0 });
    await render(<IntroVideoModal role="driver" />);
    await act(async () => {});
    expect(screen.queryByText("How the portal works")).toBeNull();
  });
  it("hides on a network error", async () => {
    get.mockRejectedValue(new Error("offline"));
    await render(<IntroVideoModal role="driver" />);
    await act(async () => {});
    expect(screen.queryByText("How the portal works")).toBeNull();
  });
});
