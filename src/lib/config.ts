export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || "https://campusfleet.vercel.app"
).replace(/\/+$/, "");

export const BRAND_COLOR = "#6d28d9";

export const RELEASES_URL =
  process.env.EXPO_PUBLIC_RELEASES_URL ||
  "https://api.github.com/repos/CampusFleet/campusfleet-mobile/releases/latest";
