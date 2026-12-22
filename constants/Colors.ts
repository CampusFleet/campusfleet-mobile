import { DARK_COLORS, LIGHT_COLORS } from "./theme";

export default {
  light: {
    text: LIGHT_COLORS.foreground,
    background: LIGHT_COLORS.background,
    tint: LIGHT_COLORS.primary,
    tabIconDefault: LIGHT_COLORS.mutedForeground,
    tabIconSelected: LIGHT_COLORS.primary,
  },
  dark: {
    text: DARK_COLORS.foreground,
    background: DARK_COLORS.background,
    tint: DARK_COLORS.primary,
    tabIconDefault: DARK_COLORS.mutedForeground,
    tabIconSelected: DARK_COLORS.primary,
  },
};
