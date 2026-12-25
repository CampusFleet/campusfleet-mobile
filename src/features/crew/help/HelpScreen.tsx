/**
 * Role "How it works" screen (web RoleGuidePage). Works without a trip, so new crew can read it before the first
 * run. Tasks and FAQs for switched-off boarding methods are hidden (guide `when`).
 * Self-contained for Phase 2; can be swapped for Phase 1's shared Help component at merge.
 */
import { NO_LOCKS } from "@/lib/boarding-locks";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ChevronDown, ChevronRight, CircleHelp } from "lucide-react-native";
import { GuideVideoSection } from "@/components/GuideVideoCard";
import { Button, Card, Screen, SectionTitle } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { appHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useBoardingLocks } from "../api";
import type { Locks } from "../schemas";
import { resolveText, stepsFor, visible, type Guide, type GuideContext } from "./types";

const ROLE_OF = { conductor: "conductor", driver: "driver" } as const;

export function HelpScreen({ guide }: { guide: Guide }) {
  const { colors } = useTheme();
  const router = useRouter();
  const locks = useBoardingLocks();
  const ctx: GuideContext = { locks: locks.data ?? NO_LOCKS };
  const [open, setOpen] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const go = (href?: string) => href && router.push(appHref(href, ROLE_OF[guide.role]));

  return (
    <Screen onRefresh={() => locks.refetch()}>
      <View style={{ gap: SPACING.xs }}>
        <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground }]}>{guide.title}</Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{guide.intro}</Text>
      </View>
      <GuideVideoSection role={ROLE_OF[guide.role]} />

      <SectionTitle>The basics</SectionTitle>
      {visible(guide.welcome, ctx).map((w, i) => (
        <Card key={w.title}>
          <View style={styles.row}>
            <View style={[styles.num, { backgroundColor: colors.brandSoft }]}>
              <Text style={[TYPE.labelStrong, { color: colors.brandText }]}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{w.title}</Text>
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{resolveText(w.body, ctx)}</Text>
            </View>
          </View>
          {w.href ? <Button variant="secondary" label="Show me" onPress={() => go(w.href)} /> : null}
        </Card>
      ))}

      <SectionTitle>How to</SectionTitle>
      {visible(guide.tasks, ctx).map((t) => {
        const isOpen = open === t.id;
        const Chevron = isOpen ? ChevronDown : ChevronRight;
        return (
          <Card key={t.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              onPress={() => setOpen(isOpen ? null : t.id)}
              style={styles.toggle}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{t.title}</Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{t.summary}</Text>
              </View>
              <Chevron size={20} color={colors.mutedForeground} />
            </Pressable>
            {isOpen ? (
              <View style={{ gap: SPACING.sm }}>
                {stepsFor(t, ctx).map((s, i) => (
                  <View key={i} style={styles.row}>
                    <Text style={[TYPE.bodyStrong, { color: colors.primary, width: 22 }]}>{`${i + 1}.`}</Text>
                    <Text style={[TYPE.body, { color: colors.foreground, flex: 1 }]}>{s}</Text>
                  </View>
                ))}
                {t.tryHref ? <Button label={t.tryLabel || "Try it"} onPress={() => go(t.tryHref)} /> : null}
              </View>
            ) : null}
          </Card>
        );
      })}

      <SectionTitle>Questions</SectionTitle>
      {visible(guide.faqs, ctx).map((f, i) => {
        const isOpen = openFaq === i;
        return (
          <Card key={f.q}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => setOpenFaq(isOpen ? null : i)} style={styles.toggle}>
              <CircleHelp size={18} color={colors.primary} />
              <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{f.q}</Text>
              {isOpen ? <ChevronDown size={20} color={colors.mutedForeground} /> : <ChevronRight size={20} color={colors.mutedForeground} />}
            </Pressable>
            {isOpen ? <Text style={[TYPE.body, { color: colors.foreground }]}>{f.a}</Text> : null}
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: SPACING.md, alignItems: "flex-start" },
  num: { width: 28, height: 28, borderRadius: RADII.pill, alignItems: "center", justifyContent: "center" },
  toggle: { flexDirection: "row", alignItems: "center", gap: SPACING.md, minHeight: 44 },
});
