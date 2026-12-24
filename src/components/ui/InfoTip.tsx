/**
 * `InfoTip`: a small ⓘ button after a heading that opens a sheet with a 1–2 sentence explanation and a
 * "Learn more" button to the user's "How it works" screen. Keeps screens to one short visible line; the longer
 * explanation sits behind the button. Never use it for form hints, errors, warnings or empty-state text.
 *
 * Card headers and toggle rows in the role kits take `info={{ text, helpHref? }}` and render this for you.
 * Inside a row that is one accessibility element (a switch row), pass `open` / `onOpenChange` so the row can
 * offer an "About …" accessibility action, since screen readers cannot reach a button nested in it.
 */
import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View, type AccessibilityActionEvent, type PressableProps } from "react-native";
import { router, type Href } from "expo-router";
import { BookOpen, Info } from "lucide-react-native";
import { SPACING, TYPE } from "@/constants/theme";
import { Sheet } from "@/features/shared/ui";
import { useHelpHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { Button, IconButton } from "./index";

/** What kit components accept as `info`. `helpHref` defaults to the current portal's help screen. */
export interface InfoProp {
  text: string;
  helpHref?: string;
}

export function InfoTip({
  text,
  label,
  helpHref,
  open: openProp,
  onOpenChange,
}: {
  text: string;
  /** The heading it explains: sheet title and "About <label>" for screen readers. */
  label: string;
  /** Where "Learn more" goes. Default: this portal's "How it works" screen. */
  helpHref?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { colors } = useTheme();
  const defaultHelp = useHelpHref();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const learnMore: Href | null = (helpHref as Href | undefined) ?? defaultHelp;

  return (
    <>
      <IconButton
        variant="ghost"
        label={`About ${label}`}
        accessibilityHint="Opens a short explanation"
        icon={<Info size={16} color={colors.mutedForeground} />}
        // 24 pt visual, 44 pt touch target (24 + 2 × 10).
        hitSlop={10}
        style={styles.trigger}
        onPress={() => setOpen(true)}
      />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={label}
        footer={
          learnMore ? (
            <Button
              variant="secondary"
              block
              label="Learn more"
              icon={<BookOpen size={18} color={colors.foreground} />}
              onPress={() => {
                setOpen(false);
                router.push(learnMore);
              }}
            />
          ) : null
        }
      >
        <Text style={[TYPE.body, { color: colors.foreground }]}>{text}</Text>
      </Sheet>
    </>
  );
}

/**
 * Puts the ⓘ right after a heading. Without `info` it renders `children` unchanged (no extra view), so kit
 * components keep their layout when no tip is given.
 */
export function WithInfo({
  info,
  label,
  children,
  open,
  onOpenChange,
}: {
  info?: InfoProp | null;
  label: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  if (!info) return <>{children}</>;
  return (
    <View style={styles.titleRow}>
      <View style={styles.shrink}>{children}</View>
      <InfoTip text={info.text} label={label} helpHref={info.helpHref} open={open} onOpenChange={onOpenChange} />
    </View>
  );
}

/**
 * For a row that is one accessibility element (switch rows): screen readers cannot reach the nested ⓘ, so the
 * row gets an "About <label>" action that opens the tip. `activate` keeps the row's normal double-tap.
 * Spread `a11y` on the row and pass `open` / `setOpen` to `WithInfo`.
 */
export function useInfoRow(info: InfoProp | null | undefined, label: string, onActivate: () => void) {
  const [open, setOpen] = useState(false);
  const a11y: Pick<PressableProps, "accessibilityActions" | "onAccessibilityAction"> = info
    ? {
        accessibilityActions: [{ name: "activate" }, { name: "info", label: `About ${label}` }],
        onAccessibilityAction: (e: AccessibilityActionEvent) => {
          if (e.nativeEvent.actionName === "info") setOpen(true);
          else if (e.nativeEvent.actionName === "activate") onActivate();
        },
      }
    : {};
  return { open, setOpen, a11y };
}

const styles = StyleSheet.create({
  trigger: { width: 24, height: 24, marginLeft: SPACING.xs },
  titleRow: { flexDirection: "row", alignItems: "center" },
  shrink: { flexShrink: 1 },
});
