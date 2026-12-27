/**
 * /transport-admin/trust-settings: "Student trust score" settings (web: section of /transport-admin/settings),
 * spec platform docs/STUDENT_TRUST.md "Settings". GET/PATCH /api/transport-admin/trust-settings. Only the
 * transport admin edits; a transport manager or super admin sees the same values read only.
 */
import { useState } from "react";
import { Text, View } from "react-native";
import { RotateCcw } from "lucide-react-native";
import { Alert, Button, Card, Field, Input, QueryState, Screen, SectionTitle } from "@/components/ui";
import { SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { useSaveTrustSettings, useTrustSettings } from "./api";
import {
  KIND_LABEL,
  TRUST_COPY as C,
  canEditTrustSettings,
  canViewTrust,
  defaultForm,
  formOf,
  validateTrustForm,
  type TrustSettingsErrors,
  type TrustSettingsForm,
} from "./logic";
import { TRUST_KINDS, type TrustSettings } from "./schemas";

export function TrustSettingsScreen() {
  const { user } = useAuth();
  if (!canViewTrust(user?.role)) {
    return (
      <Screen>
        <Alert tone="warning">{C.noAccess}</Alert>
      </Screen>
    );
  }
  return <SettingsLoader readOnly={!canEditTrustSettings(user?.role)} />;
}

function SettingsLoader({ readOnly }: { readOnly: boolean }) {
  const settings = useTrustSettings();
  return (
    <Screen onRefresh={() => settings.refetch()}>
      <QueryState query={settings}>{(s) => <TrustSettingsEditor initial={s} readOnly={readOnly} />}</QueryState>
    </Screen>
  );
}

export function TrustSettingsEditor({ initial, readOnly }: { initial: TrustSettings; readOnly: boolean }) {
  const { colors } = useTheme();
  const save = useSaveTrustSettings();
  const [form, setForm] = useState<TrustSettingsForm>(() => formOf(initial));
  const [errors, setErrors] = useState<TrustSettingsErrors>({});
  const [flash, setFlash] = useState<string | null>(null);
  const set = (patch: Partial<TrustSettingsForm>) => {
    setFlash(null);
    setForm((f) => ({ ...f, ...patch }));
  };
  const submit = () => {
    const r = validateTrustForm(form);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    save.mutate(r.value, { onSuccess: () => setFlash(C.saved) });
  };
  const num = (label: string, value: string, onChange: (v: string) => void, error?: string, hint?: string) => (
    <Field label={label} error={error} hint={hint}>
      <Input value={value} onChangeText={onChange} editable={!readOnly} keyboardType="number-pad" inputMode="numeric" accessibilityLabel={label} maxLength={4} />
    </Field>
  );
  return (
    <View style={{ gap: SPACING.md }}>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground }]}>{C.settingsTitle}</Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{C.settingsHint}</Text>
      </View>
      {readOnly ? <Alert tone="info">Only the transport admin can change these.</Alert> : null}
      <Card>
        {num("Period (days)", form.windowDays, (v) => set({ windowDays: v }), errors.windowDays, "Incidents older than this stop counting (7–365).")}
        {num("Watch below", form.watchBelow, (v) => set({ watchBelow: v }), errors.watchBelow, "Scores under this show as Watch.")}
        {num("Contact below", form.contactBelow, (v) => set({ contactBelow: v }), errors.contactBelow, "Scores under this show as Contact and alert you once.")}
      </Card>
      <SectionTitle>Points per incident</SectionTitle>
      <Card>
        {TRUST_KINDS.map((k) => (
          <View key={k}>{num(KIND_LABEL[k], form.points[k], (v) => set({ points: { ...form.points, [k]: v } }), errors[k])}</View>
        ))}
      </Card>
      {save.error ? <Alert tone="danger">{save.error instanceof Error ? save.error.message : "Could not save."}</Alert> : null}
      {flash ? <Alert tone="success">{flash}</Alert> : null}
      {!readOnly ? (
        <View style={{ flexDirection: "row", gap: SPACING.sm }}>
          <Button
            variant="secondary"
            label={C.reset}
            icon={<RotateCcw size={16} color={colors.foreground} />}
            disabled={save.isPending}
            onPress={() => {
              setErrors({});
              set(defaultForm());
            }}
          />
          <Button style={{ flex: 1 }} label={C.save} loading={save.isPending} onPress={submit} />
        </View>
      ) : null}
    </View>
  );
}
