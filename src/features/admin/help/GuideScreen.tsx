/**
 * "How it works" page (web: components/guide/GuidePage.tsx). Content comes from the portal's guide file
 * (ported from platform/src/lib/guides/<role>.ts). Each task can open the real screen it describes.
 */
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { ChevronDown, ChevronUp, CircleHelp } from "lucide-react-native";
import { GuideVideoSection } from "@/components/GuideVideoCard";
import { Button, Card, Screen } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { Muted } from "../shared/ui";
import { screenOf } from "./links";

export interface GuideTask {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  /** Web path of the screen in this portal, e.g. "/admin/users". */
  tryHref?: string;
  tryLabel?: string;
}

export interface Guide {
  title: string;
  intro: string;
  welcome: Array<{ title: string; body: string; href?: string }>;
  tasks: GuideTask[];
  faqs: Array<{ q: string; a: string }>;
}

/** `role` picks the video: admin and super admin share this screen. */
export function GuideScreen({ guide, role }: { guide: Guide; role: "admin" | "super_admin" }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const [open, setOpen] = useState<string | null>(guide.tasks[0]?.id ?? null);
  return (
    <Screen>
      <View style={{ gap: SPACING.xs }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>{guide.title}</Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{guide.intro}</Text>
      </View>
      <GuideVideoSection role={role} />

      <View style={{ gap: SPACING.sm }}>
        {guide.welcome.map((w) => (
          <Card key={w.title}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{w.title}</Text>
            <Muted>{w.body}</Muted>
            {w.href ? <Button variant="secondary" label={`Open ${w.title}`} onPress={() => router.push(to(screenOf(w.href!)))} /> : null}
          </Card>
        ))}
      </View>

      <Text accessibilityRole="header" style={[TYPE.sectionTitle, { color: colors.foreground }]}>
        How to
      </Text>
      {guide.tasks.map((t) => {
        const expanded = open === t.id;
        return (
          <Card key={t.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => setOpen(expanded ? null : t.id)}
              style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: SPACING.sm }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{t.title}</Text>
                <Muted>{t.summary}</Muted>
              </View>
              {expanded ? <ChevronUp size={18} color={colors.mutedForeground} /> : <ChevronDown size={18} color={colors.mutedForeground} />}
            </Pressable>
            {expanded ? (
              <View style={{ gap: SPACING.sm }}>
                {t.steps.map((s, i) => (
                  <View key={i} style={{ flexDirection: "row", gap: SPACING.sm }}>
                    <Text style={[TYPE.bodyStrong, { color: colors.primary, width: 20 }]}>{i + 1}.</Text>
                    <Text style={[TYPE.body, { color: colors.foreground, flex: 1 }]}>{s}</Text>
                  </View>
                ))}
                {t.tryHref ? <Button label={t.tryLabel ?? "Try it"} onPress={() => router.push(to(screenOf(t.tryHref!)))} /> : null}
              </View>
            ) : null}
          </Card>
        );
      })}

      <Text accessibilityRole="header" style={[TYPE.sectionTitle, { color: colors.foreground }]}>
        Questions
      </Text>
      {guide.faqs.map((f) => (
        <Card key={f.q}>
          <View style={{ flexDirection: "row", gap: SPACING.sm, alignItems: "flex-start" }}>
            <CircleHelp size={18} color={colors.primary} style={{ marginTop: 1 }} />
            <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{f.q}</Text>
          </View>
          <Text style={[TYPE.body, { color: colors.foreground }]}>{f.a}</Text>
        </Card>
      ))}
    </Screen>
  );
}
