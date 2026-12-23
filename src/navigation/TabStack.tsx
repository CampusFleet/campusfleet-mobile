import { Stack } from "expo-router";
import { useTheme } from "@/lib/theme-context";

/**
 * The Stack inside each bottom tab: native header, back gesture, pushed screens keep the tab bar.
 * An opaque header colour keeps content from sliding under the iOS 26 glass header on screens that do not set
 * `contentInsetAdjustmentBehavior="automatic"` yet.
 */
export function TabStack() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.card },
        headerTintColor: colors.foreground,
        headerTitleStyle: { fontWeight: "700", fontSize: 17 },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: colors.background },
      }}
    />
  );
}
