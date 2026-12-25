/// <reference types="jest" />
/**
 * Shift cutoff recommendation (platform GET /api/transport-admin/shifts/cutoff-advice): the rule
 * (longest depot drive, unknown = 60, + 10, rounded up to 5), the hint and low-value warning under the
 * "Final boarding chart" field, and the advice hook resolving to null (nothing shown) when the endpoint fails.
 */
import { render, renderHook, screen, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { api } from "@/api/client";
import { useCutoffAdvice } from "@/features/transport-admin/api";
import { CutoffAdvice } from "@/features/transport-admin/components/CutoffAdvice";
import {
  CUTOFF_LOW_WARNING,
  cutoffAdviceHint,
  isBelowRecommended,
  longestDriveMinutes,
  recommendedCutoffMinutes,
} from "@/features/transport-admin/lib/cutoff";

jest.mock("lucide-react-native", () => new Proxy({}, { get: (_t, name) => (name === "__esModule" ? true : () => null) }));
jest.mock("@/lib/theme-context", () => {
  const { LIGHT_COLORS } = jest.requireActual("@/constants/theme");
  return { useTheme: () => ({ colors: LIGHT_COLORS, isDark: false }) };
});
jest.mock("@/api/client", () => ({ api: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() } }));

const HINT_40 =
  "Recommended: at least 50 min (longest depot drive 40 min + 10). Then a bus waiting at its depot can still reach campus after the chart locks.";

describe("recommendedCutoffMinutes", () => {
  it("adds 10 to the longest drive and rounds up to 5", () => {
    expect(recommendedCutoffMinutes([40])).toBe(50);
    expect(recommendedCutoffMinutes([12, 40, 25])).toBe(50);
    expect(recommendedCutoffMinutes([41])).toBe(55);
    expect(recommendedCutoffMinutes([0])).toBe(10);
  });
  it("counts an unknown drive (and no depots) as 60", () => {
    expect(recommendedCutoffMinutes([20, null])).toBe(70);
    expect(recommendedCutoffMinutes([undefined])).toBe(70);
    expect(recommendedCutoffMinutes([])).toBe(70);
    expect(longestDriveMinutes([90, null])).toBe(90);
    expect(recommendedCutoffMinutes([90, null])).toBe(100);
  });
});

describe("cutoff hint and warning", () => {
  const advice = { recommendedMinutes: 50, longestDriveMin: 40 };
  it("words the hint", () => expect(cutoffAdviceHint(advice)).toBe(HINT_40));
  it("warns only below the recommendation", () => {
    expect(isBelowRecommended("30", advice)).toBe(true);
    expect(isBelowRecommended("50", advice)).toBe(false);
    expect(isBelowRecommended("", advice)).toBe(false);
    expect(isBelowRecommended("30", null)).toBe(false);
  });
  it("renders the hint, and the warning when the value is lower", async () => {
    const { rerender } = await render(<CutoffAdvice advice={advice} value="60" />);
    expect(screen.getByText(HINT_40)).toBeTruthy();
    expect(screen.queryByText(CUTOFF_LOW_WARNING)).toBeNull();
    await rerender(<CutoffAdvice advice={advice} value="30" />);
    expect(screen.getByText(CUTOFF_LOW_WARNING)).toBeTruthy();
  });
  it("renders nothing without advice", async () => {
    await render(<CutoffAdvice advice={null} value="5" />);
    expect(screen.queryByText(/Recommended/)).toBeNull();
    expect(screen.queryByText(CUTOFF_LOW_WARNING)).toBeNull();
  });
});

describe("useCutoffAdvice", () => {
  const wrap = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return Wrapper;
  };
  const get = api.get as jest.Mock;
  beforeEach(() => get.mockReset());

  it("reads the advice for the campus", async () => {
    get.mockResolvedValue({ recommendedMinutes: 50, longestDriveMin: 40 });
    const { result } = await renderHook(() => useCutoffAdvice("c1"), { wrapper: wrap() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ recommendedMinutes: 50, longestDriveMin: 40 });
    expect(get).toHaveBeenCalledWith("/api/transport-admin/shifts/cutoff-advice", expect.objectContaining({ query: { campusId: "c1" } }));
  });
  it("resolves to null when the endpoint fails", async () => {
    get.mockRejectedValue(new Error("404"));
    const { result } = await renderHook(() => useCutoffAdvice("c1"), { wrapper: wrap() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });
  it("does not call without a campus", async () => {
    await renderHook(() => useCutoffAdvice(null), { wrapper: wrap() });
    expect(get).not.toHaveBeenCalled();
  });
});
