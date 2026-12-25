/**
 * One-time "How the portal works" video on a portal's home (web: components/guide/IntroVideoGate.tsx).
 * Seen = SecureStore `cf_intro_video_<role>_v<version>`, else GET /api/guides?role= (`seenVersion`, the same
 * account flag the website uses). Closing in any way (button, X, Android back) stores it on the phone and POSTs
 * {action:"seen", role, version}, so web and app agree. Only for the signed-in user's own role, never while the
 * Terms dialog is up.
 */
import { useEffect, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import * as SecureStore from "expo-secure-store";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { api } from "@/api/client";
import { Button, IconButton } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { useTermsStatus } from "@/features/shared/terms";
import { GUIDE_VIDEO_VERSION, guideVideoFor, introVideoStoreKey, type GuideRole } from "@/features/shared/guideVideos";
import { GuideVideoCard } from "./GuideVideoCard";

/** Pure: show when the account's seen version is older than the current video version. */
export const introVideoUnseen = (seenVersion: unknown, version: number = GUIDE_VIDEO_VERSION) => (Number(seenVersion) || 0) < version;

export function IntroVideoModal({ role }: { role: GuideRole }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const mine = user?.role === role; // one role, one portal: never another role's video
  const terms = useTermsStatus(mine);
  const termsBlocking = Boolean(terms.data?.mustAccept);
  const [unseen, setUnseen] = useState(false);
  const [ended, setEnded] = useState(false);
  const key = introVideoStoreKey(role);

  useEffect(() => {
    if (!mine) return;
    let active = true;
    (async () => {
      const local = await SecureStore.getItemAsync(key).catch(() => null);
      if (local || !active) return;
      try {
        const d = await api.get<{ seenVersion?: number }>("/api/guides", { query: { role } });
        if (!active) return;
        if (introVideoUnseen(d?.seenVersion)) setUnseen(true);
        else await SecureStore.setItemAsync(key, "1").catch(() => {});
      } catch {
        // Offline or server error: try again next time the home opens.
      }
    })();
    return () => {
      active = false;
    };
  }, [mine, role, key]);

  const close = () => {
    setUnseen(false);
    void SecureStore.setItemAsync(key, "1").catch(() => {});
    void api.post("/api/guides", { action: "seen", role, version: GUIDE_VIDEO_VERSION }).catch(() => {});
  };

  if (!mine || !unseen || termsBlocking) return null;
  return (
    <Modal visible animationType="slide" onRequestClose={close} statusBarTranslucent>
      <View style={[styles.root, { backgroundColor: colors.background, paddingTop: insets.top + SPACING.sm }]}>
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <Text accessibilityRole="header" style={[TYPE.sectionTitle, styles.flex, { color: colors.foreground }]}>
            How the portal works
          </Text>
          <IconButton label="Close" variant="ghost" icon={<X size={22} color={colors.mutedForeground} />} onPress={close} />
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <GuideVideoCard video={guideVideoFor(role)} onEnded={() => setEnded(true)} />
        </ScrollView>
        <View style={[styles.footer, { borderTopColor: colors.border, paddingBottom: insets.bottom + SPACING.md }]}>
          <Button size="lg" block label={ended ? "Continue" : "Start using the portal"} onPress={close} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, paddingHorizontal: SPACING.lg, paddingBottom: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  flex: { flex: 1, minWidth: 0 },
  body: { padding: SPACING.lg, gap: SPACING.md, maxWidth: 720, width: "100%", alignSelf: "center" },
  footer: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.md, borderTopWidth: StyleSheet.hairlineWidth },
});
