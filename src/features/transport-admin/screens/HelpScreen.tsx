/** How it works (web /transport-admin/help, RoleGuidePage): welcome cards, tasks step by step, questions. */
import { useState } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import { GuideVideoSection } from "@/components/GuideVideoCard";
import { Button, Card, Screen } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { useFleetSettings } from "../api";
import { SectionHead } from "../components/controls";
import { transportAdminGuide } from "../lib/guide";

export function HelpScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const settings = useFleetSettings();
  const guide = transportAdminGuide(settings.data?.validationLocks ?? null);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Screen onRefresh={() => settings.refetch()}>
      <View style={{ gap: 4 }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]} accessibilityRole="header">
          {guide.title}
        </Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{guide.intro}</Text>
      </View>
      <GuideVideoSection role="transport_admin" />
      <View style={{ gap: 10 }}>
        {guide.welcome.map((w) => (
          <Card key={w.title}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{w.title}</Text>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{w.body}</Text>
            {w.screen ? <Button variant="secondary" label="Show me" onPress={() => router.push(to(w.screen!))} /> : null}
          </Card>
        ))}
      </View>
      <View style={{ gap: 10 }}>
        <SectionHead title="How do I…" />
        {guide.tasks.map((t) => {
          const isOpen = open === t.id;
          return (
            <Card key={t.id}>
              <Pressable
                onPress={() => setOpen(isOpen ? null : t.id)}
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{t.title}</Text>
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{t.summary}</Text>
                </View>
                {isOpen ? <ChevronUp size={18} color={colors.mutedForeground} /> : <ChevronDown size={18} color={colors.mutedForeground} />}
              </Pressable>
              {isOpen ? (
                <View style={{ gap: 8 }}>
                  {t.steps.map((s, i) => (
                    <View key={i} style={{ flexDirection: "row", gap: 8 }}>
                      <Text style={[TYPE.bodyStrong, { color: colors.primary, width: 20 }]}>{i + 1}.</Text>
                      <Text style={[TYPE.body, { color: colors.foreground, flex: 1 }]}>{s}</Text>
                    </View>
                  ))}
                  {t.tryScreen ? <Button label={t.tryLabel || "Try it"} onPress={() => router.push(to(t.tryScreen!))} /> : null}
                </View>
              ) : null}
            </Card>
          );
        })}
      </View>
      <View style={{ gap: 10 }}>
        <SectionHead title="Questions" />
        {guide.faqs.map((f) => (
          <Card key={f.q}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{f.q}</Text>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{f.a}</Text>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
