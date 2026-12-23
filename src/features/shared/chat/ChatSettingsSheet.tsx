/**
 * Chat settings (web: ChatSettingsColumn → profile "about", notifications, message templates).
 * Saved with PUT /api/chat/settings for the signed-in user only.
 */
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Trash2 } from "lucide-react-native";
import { Alert, Button, Field, IconButton, Input } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useChatSettings, useSaveChatSettings } from "../api";
import { Sheet, TextArea, Toggle } from "../ui";

export function ChatSettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const settings = useChatSettings();
  const save = useSaveChatSettings();
  const [about, setAbout] = useState("");
  const [tplTitle, setTplTitle] = useState("");
  const [tplText, setTplText] = useState("");
  const [tplError, setTplError] = useState<string | null>(null);

  useEffect(() => {
    if (open && settings.data) setAbout(settings.data.about || "");
  }, [open, settings.data]);

  const s = settings.data;
  const notif = { sound: s?.notifications?.sound ?? true, mentionsOnly: s?.notifications?.mentionsOnly ?? false };
  const templates = s?.templates || [];

  const addTemplate = () => {
    if (tplTitle.trim().length < 2 || tplText.trim().length < 2) {
      setTplError("Give the template a title and a message.");
      return;
    }
    setTplError(null);
    const item = { id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, title: tplTitle.trim(), message: tplText.trim() };
    save.mutate({ templates: [...templates, item] }, { onSuccess: () => { setTplTitle(""); setTplText(""); } });
  };

  return (
    <Sheet open={open} onClose={onClose} title="Chat settings" scroll={false}>
      <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.md }} keyboardShouldPersistTaps="handled">
        {settings.isError ? <Alert tone="danger">{settings.error.message}</Alert> : null}
        <Field label="About you" hint="Shown to people in your groups.">
          <Input value={about} onChangeText={setAbout} maxLength={140} placeholder="For example: Bus 12, 2nd year CSE" />
        </Field>
        <Button variant="secondary" label="Save about" loading={save.isPending && save.variables?.about !== undefined} onPress={() => save.mutate({ about: about.trim() })} />
        <Toggle label="Message sound" value={notif.sound} disabled={!s} onChange={(v) => save.mutate({ notifications: { ...notif, sound: v } })} />
        <Toggle
          label="Only when I am mentioned"
          description="Notify me only for messages that mention me or my role."
          value={notif.mentionsOnly}
          disabled={!s}
          onChange={(v) => save.mutate({ notifications: { ...notif, mentionsOnly: v } })}
        />
        <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>Message templates</Text>
        {templates.length === 0 ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>No templates yet. Add one below to reuse in any chat.</Text> : null}
        {templates.map((t) => (
          <View key={t.id} style={[styles.tpl, { borderColor: colors.border }]}>
            <View style={styles.flex}>
              <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{t.title}</Text>
              <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={2}>
                {t.message}
              </Text>
            </View>
            <IconButton
              variant="ghost"
              label={`Delete template ${t.title}`}
              icon={<Trash2 size={18} color={colors.danger} />}
              onPress={() => save.mutate({ templates: templates.filter((x) => x.id !== t.id) })}
            />
          </View>
        ))}
        <Field label="Template title">
          <Input value={tplTitle} onChangeText={setTplTitle} maxLength={60} />
        </Field>
        <Field label="Template message" error={tplError}>
          <TextArea value={tplText} onChangeText={setTplText} maxLength={500} />
        </Field>
        <Button variant="secondary" label="Add template" onPress={addTemplate} />
        {save.isError ? <Alert tone="danger">{save.error.message}</Alert> : null}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tpl: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, borderWidth: 1, borderRadius: 12, paddingLeft: SPACING.md },
});
