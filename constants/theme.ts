/**
 * CampusFleet Interface Standard (v2, December 2026) tokens ported from platform src/app/globals.css.
 * One named token per decision, light and pure-black dark values.
 * Font floor is 12 px; touch targets are >= 44 px (56 px for driver primary actions).
 */

export interface ThemeColors {
  background: string;
  card: string;
  cardElevated: string;
  subtle: string;
  foreground: string;
  mutedForeground: string;
  border: string;
  input: string;
  ring: string;
  primary: string;
  primaryPressed: string;
  primaryForeground: string;
  brandSoft: string;
  brandBorder: string;
  brandText: string;
  success: string;
  successSoft: string;
  successBorder: string;
  warning: string;
  warningSoft: string;
  warningBorder: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
  info: string;
  infoSoft: string;
  infoBorder: string;
  tabBar: string;
  overlay: string;
}

export const LIGHT_COLORS: ThemeColors = {
  background: "#f8fafc",
  card: "#ffffff",
  cardElevated: "#ffffff",
  subtle: "#f4f4f5",
  foreground: "#0f172a",
  mutedForeground: "#556275", // >= 4.5:1 on white
  border: "#e2e8f0",
  input: "#858c96", // >= 3:1 border on card (WCAG 1.4.11)
  ring: "#7c3aed",
  primary: "#7c3aed", // violet-600 (5.7:1 with white)
  primaryPressed: "#6d28d9",
  primaryForeground: "#ffffff",
  brandSoft: "#f5f3ff",
  brandBorder: "#ddd6fe",
  brandText: "#5b21b6",
  success: "#0a7552",
  successSoft: "#ecfdf5",
  successBorder: "#a7f3d0",
  warning: "#975106",
  warningSoft: "#fffbeb",
  warningBorder: "#fde68a",
  danger: "#cf1b42",
  dangerSoft: "#fff1f2",
  dangerBorder: "#fecdd3",
  info: "#026aa7", // sky-700: kept distinct from violet brand
  infoSoft: "#f0f9ff",
  infoBorder: "#bae6fd",
  tabBar: "#ffffff",
  overlay: "rgba(15, 23, 42, 0.5)",
};

export const DARK_COLORS: ThemeColors = {
  background: "#000000", // Pure Black per design.md
  card: "#0a0a0c", // Subtle elevation on OLED black while preserving contrast
  cardElevated: "#141417",
  subtle: "#16161a",
  foreground: "#f8fafc",
  mutedForeground: "#9ca8b8", // >= 4.5:1 on black/card
  border: "#242428",
  input: "#67676f", // >= 3:1 border on black
  ring: "#a78bfa",
  primary: "#a78bfa", // violet-400 (7.7:1 on black)
  primaryPressed: "#8b5cf6",
  primaryForeground: "#000000",
  brandSoft: "#1a112d",
  brandBorder: "#4c1d95",
  brandText: "#c4b5fd",
  success: "#34d399",
  successSoft: "#03261d",
  successBorder: "#065f46",
  warning: "#fbbf24",
  warningSoft: "#2c1e05",
  warningBorder: "#78350f",
  danger: "#fb7185",
  dangerSoft: "#2c0a14",
  dangerBorder: "#881337",
  info: "#38bdf8",
  infoSoft: "#08202f",
  infoBorder: "#075985",
  tabBar: "#000000",
  overlay: "rgba(0, 0, 0, 0.72)",
};

export const RADII = {
  control: 12, // rounded-xl
  card: 16, // rounded-2xl
  sheet: 22,
  pill: 999,
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

/** Minimum 12 px everywhere per design.md section 5. */
export const TYPE = {
  pageTitle: { fontSize: 22, fontWeight: "700" as const, lineHeight: 28 },
  sectionTitle: { fontSize: 16, fontWeight: "600" as const, lineHeight: 22 },
  body: { fontSize: 14, fontWeight: "400" as const, lineHeight: 20 },
  bodyStrong: { fontSize: 14, fontWeight: "600" as const, lineHeight: 20 },
  label: { fontSize: 12, fontWeight: "500" as const, lineHeight: 16 },
  labelStrong: { fontSize: 12, fontWeight: "600" as const, lineHeight: 16 },
  stat: { fontSize: 24, fontWeight: "700" as const, lineHeight: 30, fontVariant: ["tabular-nums"] as ("tabular-nums")[] },
  busHero: { fontSize: 30, fontWeight: "900" as const, lineHeight: 34 },
} as const;

export const MAP_STYLES = {
  light: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
} as const;
