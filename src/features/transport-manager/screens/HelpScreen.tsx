/**
 * /transport-manager/help: "How it works" (web RoleGuidePage for transport_manager). Content: ../guide.ts.
 * Can be swapped for the shared Help component when it lands (see phase notes).
 */
import { useState } from "react";
import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { GuideVideoSection } from "@/components/GuideVideoCard";
import { Button, Card, ListRow, Screen, SectionTitle } from "@/components/ui";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useFleetSettings } from "../api";
import { Body, Muted } from "../components/kit";
import { GUIDE_FAQS, GUIDE_INTRO, GUIDE_TASKS, GUIDE_TITLE, GUIDE_WELCOME } from "../guide";

export function HelpScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const settings = useFleetSettings();
  const ctx = { faceId: settings.data?.locks.faceId ?? true };
  const [open, setOpen] = useState<string | null>(null);
  const [faq, setFaq] = useState<number | null>(null);
  return (
    <Screen onRefresh={() => settings.refetch()}>
      <SectionTitle>{GUIDE_TITLE}</SectionTitle>
      <Body>{GUIDE_INTRO}</Body>
      <GuideVideoSection role="transport_manager" />
      <View style={{ gap: 10 }}>
        {GUIDE_WELCOME.filter((w) => !w.when || w.when(ctx)).map((w) => (
          <ListRow key={w.title} label={w.title} hint={w.body} onPress={() => router.push(to(w.screen))} />
        ))}
      </View>
      <SectionTitle>Tasks</SectionTitle>
      {GUIDE_TASKS.filter((t) => !t.when || t.when(ctx)).map((t) => {
        const isOpen = open === t.id;
        const Icon = isOpen ? ChevronDown : ChevronRight;
        return (
          <Card key={t.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              accessibilityLabel={`${t.title}. ${t.summary}`}
              onPress={() => setOpen(isOpen ? null : t.id)}
              style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Body strong>{t.title}</Body>
                <Muted>{t.summary}</Muted>
              </View>
              <Icon size={20} color={colors.mutedForeground} />
            </Pressable>
            {isOpen ? (
              <View style={{ gap: 6 }}>
                {t.steps.map((s, i) => (
                  <View key={i} style={{ flexDirection: "row", gap: 8 }}>
                    <Body strong>{`${i + 1}.`}</Body>
                    <View style={{ flex: 1 }}>
                      <Body>{s}</Body>
                    </View>
                  </View>
                ))}
                {t.screen ? <Button variant="secondary" label={t.tryLabel || "Try it"} onPress={() => router.push(to(t.screen!))} /> : null}
              </View>
            ) : null}
          </Card>
        );
      })}
      <SectionTitle>Questions</SectionTitle>
      {GUIDE_FAQS.filter((f) => !f.when || f.when(ctx)).map((f, i) => {
        const isOpen = faq === i;
        return (
          <Card key={f.q}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => setFaq(isOpen ? null : i)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Body strong>{f.q}</Body>
              </View>
              {isOpen ? <ChevronDown size={20} color={colors.mutedForeground} /> : <ChevronRight size={20} color={colors.mutedForeground} />}
            </Pressable>
            {isOpen ? <Body>{f.a}</Body> : null}
          </Card>
        );
      })}
    </Screen>
  );
}
