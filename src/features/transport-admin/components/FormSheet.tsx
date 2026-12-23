/**
 * A form or detail panel that slides up over the screen (iOS page sheet, Android full-screen modal):
 * header with Close, title and an optional primary action; scrolling body that keeps taps while the
 * keyboard is open. Used for every create / edit form of the transport admin desk.
 */
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { Button, CONTENT_MAX_WIDTH } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";

export function FormSheet({
  open,
  title,
  onClose,
  children,
  primaryLabel,
  onPrimary,
  primaryLoading,
  primaryDisabled,
  primaryVariant = "primary",
  footer,
  scroll = true,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  primaryLabel?: string;
  onPrimary?: () => void;
  primaryLoading?: boolean;
  primaryDisabled?: boolean;
  primaryVariant?: "primary" | "danger" | "success";
  /** Extra buttons under the primary one (e.g. Delete). */
  footer?: ReactNode;
  /** false for content that scrolls itself (a map). */
  scroll?: boolean;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "ios" ? 8 : insets.top + 8;
  const body = <View style={styles.body}>{children}</View>;
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.header, { paddingTop: topPad, borderBottomColor: colors.border, backgroundColor: colors.card }]}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={6}
            style={({ pressed }) => [styles.close, { opacity: pressed ? 0.6 : 1 }]}
          >
            <X size={22} color={colors.foreground} />
          </Pressable>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]} numberOfLines={2} accessibilityRole="header">
            {title}
          </Text>
        </View>
        {scroll ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
            {body}
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>{body}</View>
        )}
        {primaryLabel || footer ? (
          <View style={[styles.footer, { paddingBottom: insets.bottom + 12, borderTopColor: colors.border, backgroundColor: colors.card }]}>
            <View style={styles.footerInner}>
              {primaryLabel ? (
                <Button
                  label={primaryLabel}
                  variant={primaryVariant}
                  size="lg"
                  block
                  loading={primaryLoading}
                  disabled={primaryDisabled}
                  onPress={onPrimary}
                />
              ) : null}
              {footer}
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, paddingHorizontal: SPACING.sm, paddingBottom: 8, borderBottomWidth: 1 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  body: { width: "100%", maxWidth: CONTENT_MAX_WIDTH, alignSelf: "center", padding: SPACING.lg, gap: SPACING.lg },
  footer: { borderTopWidth: 1, paddingTop: 12, paddingHorizontal: SPACING.lg },
  footerInner: { width: "100%", maxWidth: CONTENT_MAX_WIDTH, alignSelf: "center", gap: SPACING.sm },
});
