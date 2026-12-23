import { Linking, StyleSheet, Text, View } from "react-native";
import { Smartphone } from "lucide-react-native";
import { Button } from "@/components/ui";
import { ROLE_LABELS, isAppRole } from "@/core/roles";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { APP_NAMES, appVariant, downloadUrlFor, variantForRole } from "@/lib/app-variant";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";

/** Signed in to the other store app's role (e.g. a conductor in the student app): point to the right app. */
export default function WrongAppScreen() {
  const { user, signOut } = useAuth();
  const { colors } = useTheme();
  const here = appVariant();
  const target = variantForRole(user?.role);
  const roleLabel = user && isAppRole(user.role) ? ROLE_LABELS[user.role] : "your role";
  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={[styles.icon, { backgroundColor: colors.brandSoft }]}>
          <Smartphone size={28} color={colors.primary} />
        </View>
        <Text style={[TYPE.pageTitle, { color: colors.foreground, textAlign: "center" }]} accessibilityRole="header">
          Use {APP_NAMES[target]}
        </Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground, textAlign: "center" }]}>
          You signed in as {roleLabel}. {APP_NAMES[here]} is for {here === "student" ? "students and teachers" : "crew and transport staff"}.
          Your tools are in the {APP_NAMES[target]} app.
        </Text>
        <Button block size="lg" label={`Get ${APP_NAMES[target]}`} onPress={() => void Linking.openURL(downloadUrlFor(target))} />
        <Button block variant="secondary" label="Sign out" onPress={() => void signOut()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "center", padding: SPACING.lg },
  card: { width: "100%", maxWidth: 440, alignSelf: "center", padding: SPACING.xxl, gap: SPACING.lg, borderRadius: RADII.card, borderWidth: 1, alignItems: "center" },
  icon: { width: 56, height: 56, borderRadius: RADII.card, alignItems: "center", justifyContent: "center" },
});
