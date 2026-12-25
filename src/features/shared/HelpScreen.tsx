/**
 * "How it works" for any role. Renders a guide (src/features/shared/guides/<role>.ts) passed as a prop:
 * intro, the welcome cards ("Show me"), one card per task with numbered steps and a "Try it" link to the real
 * screen, and the FAQ. Steps that depend on the campus's boarding methods follow `locks` (live policy, cached).
 */
import { NO_LOCKS } from "@/lib/boarding-locks";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { ArrowRight, ChevronDown, ChevronUp, HelpCircle } from "lucide-react-native";
import { GuideVideoSection } from "@/components/GuideVideoCard";
import { Button, Card, Screen, SectionTitle } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { appHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useBoardingPolicy } from "./api";
import { resolveText, stepsFor, visible, type Guide, type GuideContext } from "./guides";
import { CardHeader } from "./ui";

/** All methods off until the campus policy loads: steps for a method only show once it is known to be on. */

export function HelpScreen({ guide, ctx: ctxOverride }: { guide: Guide; ctx?: GuideContext }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const policy = useBoardingPolicy();
  const ctx: GuideContext = ctxOverride ?? { locks: policy.data ?? NO_LOCKS };
  const tasks = visible(guide.tasks, ctx);
  const faqs = visible(guide.faqs, ctx);
  const welcome = visible(guide.welcome, ctx);
  const open = (href?: string) => href && router.push(appHref(href, user?.role));

  return (
    <Screen onRefresh={() => policy.refetch()}>
      <View style={{ gap: SPACING.xs }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]} accessibilityRole="header">
          {guide.title}
        </Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{guide.intro}</Text>
      </View>
      <GuideVideoSection role={guide.role} />

      <View style={{ gap: SPACING.sm }}>
        {welcome.map((w) => (
          <Pressable
            key={w.title}
            accessibilityRole={w.href ? "button" : undefined}
            accessibilityLabel={`${w.title}. ${resolveText(w.body, ctx)}`}
            disabled={!w.href}
            onPress={() => open(w.href)}
            style={({ pressed }) => [styles.welcome, { backgroundColor: pressed ? colors.subtle : colors.card, borderColor: colors.border }]}
          >
            <View style={styles.flex}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{w.title}</Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{resolveText(w.body, ctx)}</Text>
            </View>
            {w.href ? <ArrowRight size={18} color={colors.mutedForeground} /> : null}
          </Pressable>
        ))}
      </View>

      <SectionTitle>Step by step</SectionTitle>
      {tasks.map((t) => {
        const steps = stepsFor(t, ctx);
        return (
          <Card key={t.id}>
            <CardHeader title={t.title} subtitle={t.summary} />
            <View style={{ gap: SPACING.sm }} accessibilityRole="list">
              {steps.map((s, i) => (
                <View key={i} style={styles.step}>
                  <View style={[styles.stepNum, { backgroundColor: colors.brandSoft }]}>
                    <Text style={[TYPE.labelStrong, { color: colors.brandText }]}>{i + 1}</Text>
                  </View>
                  <Text style={[TYPE.body, styles.flex, { color: colors.foreground }]}>{s}</Text>
                </View>
              ))}
            </View>
            {t.tryHref ? (
              <Button
                variant="secondary"
                label={t.tryLabel ?? "Try it"}
                icon={<ArrowRight size={16} color={colors.foreground} />}
                onPress={() => open(t.tryHref)}
              />
            ) : null}
          </Card>
        );
      })}

      <SectionTitle>Questions</SectionTitle>
      <Card style={{ gap: 0, paddingVertical: SPACING.xs }}>
        {faqs.map((f, i) => (
          <Faq key={f.q} q={f.q} a={resolveText(f.a, ctx)} last={i === faqs.length - 1} />
        ))}
      </Card>
    </Screen>
  );
}

function Faq({ q, a, last }: { q: string; a: string; last: boolean }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <View style={[!last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={styles.faqRow}
      >
        <HelpCircle size={18} color={colors.primary} />
        <Text style={[TYPE.bodyStrong, styles.flex, { color: colors.foreground }]}>{q}</Text>
        <Icon size={18} color={colors.mutedForeground} />
      </Pressable>
      {open ? <Text style={[TYPE.body, { color: colors.mutedForeground, paddingBottom: SPACING.md, paddingLeft: 28 }]}>{a}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  welcome: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, borderRadius: 16, borderWidth: 1 },
  step: { flexDirection: "row", gap: SPACING.md, alignItems: "flex-start" },
  stepNum: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: -1 },
  faqRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: SPACING.sm },
});
