import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, useSegments, type Theme } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo } from "react";
import { ActivityIndicator, View } from "react-native";
import "react-native-reanimated";

import { RingingModal } from "@/components/RingingModal";
import { UpdateBanner } from "@/components/UpdateBanner";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { AppThemeProvider, useTheme } from "@/lib/theme-context";
import { UpdateProvider } from "@/lib/update-context";

export { ErrorBoundary } from "expo-router";

export const unstable_settings = {
  anchor: "(tabs)",
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  return (
    <AppThemeProvider>
      <UpdateProvider>
        <AuthProvider>
          <RootLayoutNav />
        </AuthProvider>
      </UpdateProvider>
    </AppThemeProvider>
  );
}

function RootLayoutNav() {
  const { colors, isDark } = useTheme();
  const { user, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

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

  useEffect(() => {
    if (loading) return;
    const first = segments[0];
    const inLogin = first === "login" || first === "auth";
    if (!user && !inLogin) {
      router.replace("/login");
    } else if (user && first === "login") {
      router.replace("/(tabs)");
    }
  }, [user, loading, segments, router]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.background }}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <UpdateBanner />
      {user ? <RingingModal /> : null}
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.card },
          headerTintColor: colors.foreground,
          headerTitleStyle: { fontWeight: "700", fontSize: 17 },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ title: "Onboarding & Face ID" }} />
        <Stack.Screen name="leave-early" options={{ title: "Leave early" }} />
        <Stack.Screen name="wallet" options={{ title: "Pass & Wallet" }} />
        <Stack.Screen name="crew-map" options={{ title: "Live route map" }} />
        <Stack.Screen name="crew-scanner" options={{ title: "Scan boarding pass" }} />
        <Stack.Screen name="crew-seats" options={{ title: "Seat map" }} />
        <Stack.Screen name="crew-halts" options={{ title: "Halts & SOS" }} />
        <Stack.Screen name="teacher-gate-passes" options={{ title: "Gate passes" }} />
        <Stack.Screen name="teacher-schedule" options={{ title: "Class schedule" }} />
        <Stack.Screen name="teacher-commute" options={{ title: "My commute" }} />
        <Stack.Screen name="manager-security" options={{ title: "Security alerts" }} />
        <Stack.Screen name="manager-fleet" options={{ title: "Live fleet map" }} />
        <Stack.Screen name="manager-payments" options={{ title: "Fee submissions" }} />
        <Stack.Screen name="admin-users" options={{ title: "Accounts & roles" }} />
        <Stack.Screen name="admin-zones" options={{ title: "Zones & payroll" }} />
        <Stack.Screen name="super-admin-campuses" options={{ title: "Campuses" }} />
        <Stack.Screen name="super-admin-trips" options={{ title: "Inter-campus trips" }} />
        <Stack.Screen name="engineer-hardware" options={{ title: "Hardware & transit" }} />
        <Stack.Screen name="developer-errors" options={{ title: "Error inbox" }} />
        <Stack.Screen name="modal" options={{ presentation: "modal", title: "About" }} />
      </Stack>
    </ThemeProvider>
  );
}
