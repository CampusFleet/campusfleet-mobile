/**
 * Bottom sheet (web `Sheet`): a modal panel from the bottom with a title, scrollable body and a footer in thumb
 * reach. Back button / tap outside closes it.
 */
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { IconButton } from "@/components/ui";
import { CONTENT_MAX_WIDTH } from "@/components/ui/screen";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.fill}>
        <Pressable accessibilityLabel="Close" style={[styles.fill, { backgroundColor: colors.overlay }]} onPress={onClose} />
        <View
          accessibilityViewIsModal
          style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border, paddingBottom: insets.bottom + SPACING.lg }]}
        >
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[TYPE.sectionTitle, { color: colors.foreground, flex: 1 }]} numberOfLines={2}>
              {title}
            </Text>
            <IconButton label="Close" variant="ghost" icon={<X size={20} color={colors.foreground} />} onPress={onClose} />
          </View>
          <ScrollView style={styles.body} contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.sm }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={{ gap: SPACING.sm }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  panel: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: "center",
    maxHeight: "90%",
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    gap: SPACING.md,
  },
  header: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, minHeight: 48 },
  body: { flexGrow: 0 },
});
