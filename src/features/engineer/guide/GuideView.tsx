/**
 * "How it works" page for one portal (web: components/guide/GuidePage): search, tasks as numbered steps with a
 * button that opens the real screen, "Helpful?" feedback (POST /api/guides) and common questions.
 * Content lives in a `AppGuide` object per role (platform/src/lib/guides/<role>.ts, adapted to the app).
 * Reusable by every role.
 */
import { useMemo, useState } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { ChevronDown, ChevronUp, Search, ThumbsDown, ThumbsUp } from "lucide-react-native";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/api/client";
import { GuideVideoSection } from "@/components/GuideVideoCard";
import { Alert, Button, Card, IconButton, Input, Screen } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";

export interface AppGuideTask {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  /** Screen inside the user's portal ("" = portal home), opened with usePortalHref. */
  tryScreen?: string;
  tryLabel?: string;
}

export interface AppGuide {
  /** Role name as the server knows it (feedback goes to /api/guides; also picks the video). */
  role: "transport_engineer" | "developer";
  title: string;
  intro: string;
  tasks: AppGuideTask[];
  faqs: { q: string; a: string }[];
}

export function GuideView({ guide }: { guide: AppGuide }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const [query, setQuery] = useState("");
  const [rated, setRated] = useState<Record<string, boolean>>({});
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const feedback = useMutation({
    mutationFn: (v: { taskId: string; helpful: boolean }) => api.post("/api/guides", { action: "feedback", role: guide.role, ...v }),
  });

  const q = query.trim().toLowerCase();
  const tasks = useMemo(
    () => guide.tasks.filter((t) => !q || [t.title, t.summary, ...t.steps].some((s) => s.toLowerCase().includes(q))),
    [guide.tasks, q]
  );
  const faqs = useMemo(() => guide.faqs.filter((f) => !q || f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q)), [guide.faqs, q]);

  const rate = (taskId: string, helpful: boolean) => {
    setRated((r) => ({ ...r, [taskId]: helpful }));
    feedback.mutate({ taskId, helpful });
  };

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]} accessibilityRole="header">
          {guide.title}
        </Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{guide.intro}</Text>
      </View>
      <GuideVideoSection role={guide.role} />
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Search size={16} color={colors.mutedForeground} />
          <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Search help</Text>
        </View>
        <Input value={query} onChangeText={setQuery} placeholder="What do you want to do?" accessibilityLabel="Search help" autoCorrect={false} />
      </View>

      {tasks.length === 0 && faqs.length === 0 ? <Alert tone="info">Nothing matches “{query.trim()}”. Try another word.</Alert> : null}

      {tasks.map((t) => (
        <Card key={t.id}>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]} accessibilityRole="header">
            {t.title}
          </Text>
          <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{t.summary}</Text>
          <View style={{ gap: SPACING.sm }}>
            {t.steps.map((s, i) => (
              <View key={i} style={{ flexDirection: "row", gap: SPACING.sm }}>
                <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" }}>
                  <Text style={[TYPE.labelStrong, { color: colors.brandText }]}>{i + 1}</Text>
                </View>
                <Text style={[TYPE.body, { color: colors.foreground, flex: 1 }]}>{s}</Text>
              </View>
            ))}
          </View>
          {t.tryScreen !== undefined ? <Button variant="secondary" label={t.tryLabel || "Open the screen"} onPress={() => router.navigate(to(t.tryScreen ?? ""))} /> : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm }} accessibilityLabel={`Was "${t.title}" helpful?`}>
            <Text style={[TYPE.label, { color: colors.mutedForeground, flex: 1 }]}>
              {t.id in rated ? (rated[t.id] ? "Thanks for telling us." : "Thanks. We will make this clearer.") : "Helpful?"}
            </Text>
            <IconButton
              label="Yes, helpful"
              variant={rated[t.id] === true ? "primary" : "secondary"}
              icon={<ThumbsUp size={16} color={rated[t.id] === true ? colors.primaryForeground : colors.foreground} />}
              onPress={() => rate(t.id, true)}
              accessibilityState={{ selected: rated[t.id] === true }}
            />
            <IconButton
              label="No, not helpful"
              variant={rated[t.id] === false ? "primary" : "secondary"}
              icon={<ThumbsDown size={16} color={rated[t.id] === false ? colors.primaryForeground : colors.foreground} />}
              onPress={() => rate(t.id, false)}
              accessibilityState={{ selected: rated[t.id] === false }}
            />
          </View>
        </Card>
      ))}

      {faqs.length > 0 ? (
        <View style={{ gap: SPACING.sm }}>
          <Text style={[TYPE.sectionTitle, { color: colors.foreground }]} accessibilityRole="header">
            Common questions
          </Text>
          {faqs.map((f, i) => {
            const open = openFaq === i;
            return (
              <Pressable
                key={f.q}
                onPress={() => setOpenFaq(open ? null : i)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                style={{ minHeight: 52, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: RADII.card, padding: SPACING.lg, gap: SPACING.sm }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm }}>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground, flex: 1 }]}>{f.q}</Text>
                  {open ? <ChevronUp size={18} color={colors.mutedForeground} /> : <ChevronDown size={18} color={colors.mutedForeground} />}
                </View>
                {open ? <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{f.a}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </Screen>
  );
}
