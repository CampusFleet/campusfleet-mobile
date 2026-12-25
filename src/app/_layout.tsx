/**
 * Root: providers, then one Stack whose screens are guarded by the session.
 * Signed out → only /login and /auth/callback. Signed in → only the user's own portal (one role, one portal,
 * same rule as the website). `index` redirects to that portal.
 */
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo } from "react";
import "react-native-reanimated";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { RingingModal } from "@/components/RingingModal";
import { TermsGate } from "@/components/TermsGate";
import { UpdateBanner } from "@/components/UpdateBanner";
import { OtaUpdateBanner } from "@/components/OtaUpdateBanner";
import { QueryProvider } from "@/api/query-client";
import { PORTAL_OF_ROLE, isAppRole, type AppRole } from "@/core/roles";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { AppThemeProvider, useTheme } from "@/lib/theme-context";
import { UpdateProvider } from "@/lib/update-context";
import { useNotificationLinks } from "@/lib/notification-links";
import { useOfflineMapAutoRefresh } from "@/lib/offline-map";
import { appVariant, roleFitsThisApp } from "@/lib/app-variant";

export { ErrorBoundary } from "expo-router";

// Staff app: define the driver's background GPS task before anything renders. When Android restarts the app in the
// background to deliver a location update, only module scope runs, so the task must be registered here.
if (appVariant() === "staff") require("@/features/driver/location-task");

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <KeyboardProvider>
      <AppThemeProvider>
        <UpdateProvider>
          <AuthProvider>
            <SessionProviders />
          </AuthProvider>
        </UpdateProvider>
      </AppThemeProvider>
    </KeyboardProvider>
  );
}

function SessionProviders() {
  const { user } = useAuth();
  return (
    <QueryProvider userId={user?.id ?? null}>
      <RootNavigator />
    </QueryProvider>
  );
}

/** Folder name of each role's portal under src/app ("/transport-admin" → "transport-admin"). */
const PORTAL_SCREENS = Object.entries(PORTAL_OF_ROLE).map(([role, path]) => ({ role: role as AppRole, name: path.slice(1) }));


function RootNavigator() {
  const { colors, isDark } = useTheme();
  const { user, loading } = useAuth();
  const role: AppRole | null = user ? (isAppRole(user.role) ? user.role : "student") : null;
  const fits = roleFitsThisApp(role);
  useNotificationLinks(loading || !fits ? null : role);
  // Saved campus map (Account → Offline map): re-downloaded on Wi-Fi once it is 30 days old.
  useOfflineMapAutoRefresh(!loading && Boolean(user) && fits);

  // Keep the splash screen up while the stored session loads, so the user never sees a login flash.
  useEffect(() => {
    if (!loading) SplashScreen.hideAsync().catch(() => {});
  }, [loading]);

  const navTheme = useMemo<Theme>(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.card,
        text: colors.foreground,
        border: colors.border,
        notification: colors.danger,
      },
    };
  }, [colors, isDark]);

  if (loading) return null;

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <UpdateBanner />
      <OtaUpdateBanner />
      {user ? <RingingModal /> : null}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" />
        </Stack.Protected>
        <Stack.Protected guard={Boolean(user) && !fits}>
          <Stack.Screen name="wrong-app" />
        </Stack.Protected>
        <Stack.Protected guard={Boolean(user) && fits}>
          <Stack.Screen name="index" />
          {/* Every portal is declared (undeclared routes are open by default). Only the user's own opens, and only in its own app (`fits`). */}
          {PORTAL_SCREENS.map((p) => (
            <Stack.Protected key={p.name} guard={role === p.role}>
              <Stack.Screen name={p.name} />
            </Stack.Protected>
          ))}
        </Stack.Protected>
        <Stack.Screen name="auth/callback" />
        <Stack.Screen name="+not-found" options={{ headerShown: true, title: "Not found" }} />
      </Stack>
      {user && fits ? <TermsGate /> : null}
    </ThemeProvider>
  );
}
