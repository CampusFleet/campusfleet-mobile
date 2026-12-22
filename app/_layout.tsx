import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import "react-native-reanimated";

import { useColorScheme } from "@/components/useColorScheme";
import { RingingModal } from "@/components/RingingModal";
import { UpdateBanner } from "@/components/UpdateBanner";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { UpdateProvider } from "@/lib/update-context";
import { BRAND_COLOR } from "@/lib/config";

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
    <UpdateProvider>
      <AuthProvider>
        <RootLayoutNav />
      </AuthProvider>
    </UpdateProvider>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { user, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const inLogin = segments[0] === "login";
    if (!user && !inLogin) {
      router.replace("/login");
    } else if (user && inLogin) {
      router.replace("/(tabs)");
    }
  }, [user, loading, segments, router]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" color={BRAND_COLOR} />
      </View>
    );
  }

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      <UpdateBanner />
      {user ? <RingingModal /> : null}
      <Stack>
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="leave-early" options={{ title: "Leave early" }} />
        <Stack.Screen name="wallet" options={{ title: "Pass & Wallet" }} />
        <Stack.Screen name="crew-scanner" options={{ title: "Scan boarding pass" }} />
        <Stack.Screen name="crew-seats" options={{ title: "Seat map" }} />
        <Stack.Screen name="crew-halts" options={{ title: "Halts & SOS" }} />
        <Stack.Screen name="teacher-gate-passes" options={{ title: "Gate passes" }} />
        <Stack.Screen name="teacher-schedule" options={{ title: "Class schedule" }} />
        <Stack.Screen name="teacher-commute" options={{ title: "My commute" }} />
        <Stack.Screen name="manager-security" options={{ title: "Security alerts" }} />
        <Stack.Screen name="manager-fleet" options={{ title: "Live fleet" }} />
        <Stack.Screen name="manager-payments" options={{ title: "Fee submissions" }} />
        <Stack.Screen name="developer-errors" options={{ title: "Error inbox" }} />
        <Stack.Screen name="modal" options={{ presentation: "modal", title: "About" }} />
      </Stack>
    </ThemeProvider>
  );
}
