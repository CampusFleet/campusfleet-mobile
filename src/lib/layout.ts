import { useWindowDimensions } from "react-native";

/**
 * Adaptive layout breakpoints for iPhone, iPad, Android phones, and Android tablets (≥ 600 / 768 dp).
 * Uses useWindowDimensions() so Split View, Slide Over, rotation, and freeform windows update live.
 */
export function useResponsiveLayout() {
  const { width, height } = useWindowDimensions();
  const isTablet = width >= 768;
  const isLandscape = width > height;
  const contentMaxWidth = isTablet ? (width >= 1024 ? 980 : 860) : undefined;
  return { width, height, isTablet, isLandscape, contentMaxWidth };
}
