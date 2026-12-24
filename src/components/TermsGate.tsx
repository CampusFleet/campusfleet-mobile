/**
 * Asks signed-in users to accept the Terms and Conditions (web: src/components/common/TermsGate.tsx).
 * - Terms in force not accepted → full-screen dialog: accept, delete account (typed DELETE), or contact us.
 * - Update scheduled and not accepted yet → dismissible card until the effective date.
 * Skipped on onboarding, which has its own required checkbox.
 */
import { useState } from "react";
import { Alert as NativeAlert, Linking, Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { usePathname } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FileText, Mail, Trash2, X } from "lucide-react-native";
import { Button, Field, IconButton, Input } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { useDeleteAccount } from "@/features/shared/api";
import { formatTermsDate, termsUrl, useAcceptTerms, useTermsStatus } from "@/features/shared/terms";

export function TermsGate() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const pathname = usePathname() || "";
  const skip = !user || pathname.includes("onboarding");
  const status = useTermsStatus(!skip);
  const accept = useAcceptTerms();
  const del = useDeleteAccount();
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState("");
  const [hiddenBanner, setHiddenBanner] = useState<string | null>(null);
  const s = status.data;
  if (skip || !s) return null;

  const contact = s.contactEmail
    ? () => void Linking.openURL(`mailto:${s.contactEmail}?subject=${encodeURIComponent("Question about the Campus Fleet Terms and Conditions")}`)
    : null;
  const error = accept.error?.message || del.error?.message || null;

  if (s.mustAccept && s.current) {
    const cur = s.current;
    return (
      <Modal visible animationType="slide" onRequestClose={() => {}} statusBarTranslucent>
        <ScrollView
          style={{ backgroundColor: colors.background }}
          contentContainerStyle={[styles.sheet, { paddingTop: insets.top + SPACING.xl, paddingBottom: insets.bottom + SPACING.xl }]}
        >
          <View style={styles.row}>
            <FileText size={22} color={colors.primary} />
            <Text accessibilityRole="header" style={[TYPE.sectionTitle, styles.flex, { color: colors.foreground }]}>
              {deleting ? "Delete your account?" : "We've updated our Terms and Conditions"}
            </Text>
          </View>
          {!deleting ? (
            <>
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                In force since {formatTermsDate(cur.effectiveAt)} (version {cur.version}). Please read and accept them to keep using Campus Fleet.
              </Text>
              <View style={[styles.box, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>What changed</Text>
                <Text style={[TYPE.body, { color: colors.foreground }]}>{cur.summary}</Text>
              </View>
              <Button variant="secondary" label="Read the full terms" onPress={() => void WebBrowser.openBrowserAsync(termsUrl(cur.version))} />
              <Button size="lg" label="I agree to the updated terms" loading={accept.isPending} disabled={accept.isPending || del.isPending} onPress={() => accept.mutate(cur.version)} />
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                Don&apos;t agree? You can delete your account, which also deletes your Face ID data{contact ? ", or contact us with questions." : "."}
              </Text>
              <Button
                variant="danger"
                label="Delete my account"
                icon={<Trash2 size={16} color={colors.danger} />}
                disabled={accept.isPending}
                onPress={() => {
                  setTyped("");
                  del.reset();
                  setDeleting(true);
                }}
              />
              {contact ? <Button variant="ghost" label="Contact us" icon={<Mail size={16} color={colors.foreground} />} onPress={contact} /> : null}
            </>
          ) : (
            <>
              <Text style={[TYPE.body, { color: colors.foreground }]}>
                This permanently deletes your profile, pass, bookings, boarding history and Face ID data, and signs you out on all devices. It can&apos;t be undone.
              </Text>
              <Field label="Type DELETE to confirm">
                <Input value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} />
              </Field>
              <Button
                variant="danger"
                label="Permanently delete"
                loading={del.isPending}
                disabled={del.isPending || typed.trim().toUpperCase() !== "DELETE"}
                onPress={() =>
                  del.mutate(undefined, {
                    onSuccess: () => {
                      NativeAlert.alert("Account deleted", "Your account and transit data were permanently deleted.");
                      void signOut();
                    },
                  })
                }
              />
              <Button variant="secondary" label="Back" disabled={del.isPending} onPress={() => setDeleting(false)} />
            </>
          )}
          {error ? (
            <Text accessibilityRole="alert" style={[TYPE.labelStrong, { color: colors.danger }]}>
              {error}
            </Text>
          ) : null}
        </ScrollView>
      </Modal>
    );
  }

  if (s.upcomingPending && s.upcoming && hiddenBanner !== s.upcoming.version) {
    const up = s.upcoming;
    return (
      <View
        accessibilityRole="summary"
        style={[styles.banner, { bottom: insets.bottom + 88, backgroundColor: colors.card, borderColor: colors.border }]}
      >
        <View style={styles.row}>
          <Text style={[TYPE.bodyStrong, styles.flex, { color: colors.foreground }]}>Our Terms and Conditions change on {formatTermsDate(up.effectiveAt)}.</Text>
          <IconButton label="Hide this message" icon={<X size={18} color={colors.mutedForeground} />} onPress={() => setHiddenBanner(up.version)} />
        </View>
        <View style={styles.row}>
          <Button variant="secondary" label="Review" onPress={() => void WebBrowser.openBrowserAsync(termsUrl(up.version))} style={styles.flex} />
          <Button label="Accept now" loading={accept.isPending} onPress={() => accept.mutate(up.version)} style={styles.flex} />
        </View>
        {error ? <Text style={[TYPE.labelStrong, { color: colors.danger }]}>{error}</Text> : null}
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: SPACING.xl, gap: SPACING.lg, maxWidth: 640, width: "100%", alignSelf: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  flex: { flex: 1, minWidth: 0 },
  box: { borderWidth: 1, borderRadius: RADII.control, padding: SPACING.md, gap: SPACING.xs },
  banner: { position: "absolute", left: SPACING.md, right: SPACING.md, borderWidth: 1, borderRadius: RADII.card, padding: SPACING.md, gap: SPACING.sm, elevation: 6 },
});
