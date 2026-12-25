/**
 * Account / Settings for any role (web: components/common/SettingsView + settings/* sections).
 *
 * Order follows the web page: who you are → role sections (`children`: profile form, commute settings) →
 * appearance → offline map (campus area download) → notifications (push on this phone, call-style alert permissions, email categories) → help and
 * alerts → about (version, update check) → data export → sign out → delete account (typed DELETE).
 */
import { useState, type ReactNode } from "react";
import { Alert as NativeAlert, Linking, Platform, Share, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Bell, BellRing, Download, HelpCircle, Info, LogOut, Moon, RefreshCw, ShieldCheck, Trash2 } from "lucide-react-native";
import { Alert, Badge, Button, Card, Field, Input, ListRow, Screen, Segmented } from "@/components/ui";
import { CallAlertPermissionCard } from "@/components/CallAlertPermissionCard";
import { SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { API_BASE_URL } from "@/lib/config";
import { formatRoleLabel } from "@/lib/format";
import { CHANNEL_ROLL_CALL, openAlertChannelSettings, openAppNotificationSettings, sendTestRingNotification } from "@/lib/push";
import { useTheme, type ThemeMode } from "@/lib/theme-context";
import { useAppUpdate } from "@/lib/update-context";
import { runningUpdateLabel } from "@/components/OtaUpdateBanner";
import { usePortalHref } from "@/navigation/hrefs";
import { useDeleteAccount, useNotifPrefs, useSaveNotifPrefs, useSessionUser } from "./api";
import type { NotifPrefs } from "./schemas";
import { OfflineMapCard } from "./OfflineMapCard";
import { Avatar, CardHeader, Sheet, Toggle } from "./ui";

export function AccountScreen({
  children,
  photoUrl,
  photoNote,
  exportExtra,
  onRefresh,
}: {
  /** Role sections between the header and appearance (profile form, home stop, my bus...). */
  children?: ReactNode;
  /** Photo to show (e.g. the student's pass photo); falls back to the session photo. */
  photoUrl?: string | null;
  /** One line under the photo, e.g. how to change it. */
  photoNote?: string;
  /** Extra data for "Export your data" (e.g. the student profile). */
  exportExtra?: () => Promise<Record<string, unknown>>;
  onRefresh?: () => Promise<unknown>;
}) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const session = useSessionUser();
  const name = session.data?.fullName || user?.fullName || null;
  const email = session.data?.email || user?.email || null;

  return (
    <Screen onRefresh={() => Promise.all([session.refetch(), onRefresh?.()])}>
      <Card>
        <View style={styles.who}>
          <Avatar name={name} photoUrl={photoUrl ?? session.data?.photoUrl ?? user?.photoUrl} size={64} />
          <View style={styles.flex}>
            <Text style={[TYPE.pageTitle, { color: colors.foreground }]} numberOfLines={2}>
              {name || "Name not set"}
            </Text>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]} numberOfLines={1}>
              {email || "Email not set"}
            </Text>
            <View style={styles.badges}>
              <Badge tone="brand">{formatRoleLabel(user?.role)}</Badge>
              {session.data?.campus ? <Badge>{session.data.campus}</Badge> : null}
            </View>
          </View>
        </View>
        {photoNote ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{photoNote}</Text> : null}
      </Card>

      {children}

      <AppearanceCard />
      <OfflineMapCard />
      <NotificationsCard email={email} />
      <HelpCard />
      <AboutCard />
      <DataCard exportExtra={exportExtra} />
      <SignOutCard />
    </Screen>
  );
}

function AppearanceCard() {
  const { colors, mode, setMode } = useTheme();
  return (
    <Card>
      <CardHeader icon={<Moon size={20} color={colors.primary} />} title="Appearance" subtitle="Dark mode uses pure black, easy on OLED screens." />
      <Segmented<ThemeMode>
        value={mode}
        onChange={setMode}
        options={[
          { value: "system", label: "System" },
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
        ]}
      />
    </Card>
  );
}

function NotificationsCard({ email }: { email: string | null }) {
  const { colors } = useTheme();
  const { pushStatus, refreshPush, user } = useAuth();
  const commuter = user?.role === "student" || user?.role === "teacher";
  const prefs = useNotifPrefs();
  const save = useSaveNotifPrefs();
  const [busy, setBusy] = useState(false);
  const [ringMsg, setRingMsg] = useState<string | null>(null);
  const pushOn = /enabled/i.test(pushStatus);

  const setPref = (key: keyof NotifPrefs, value: boolean) => {
    const cur = prefs.data;
    if (!cur) return;
    const next =
      key === "allEmails" ? { ...cur, allEmails: value, notifDefault: value, notifTrip: value, notifBilling: value, notifGeneral: value } : { ...cur, [key]: value };
    save.mutate(next);
  };

  return (
    <>
      <CallAlertPermissionCard />
      <Card>
        <CardHeader icon={<Bell size={20} color={colors.primary} />} title="Notifications" />
        <View style={styles.pushRow}>
          <View style={styles.flex}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Notifications on this phone</Text>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{pushStatus}</Text>
          </View>
          <Badge tone={pushOn ? "green" : "amber"} dot>
            {pushOn ? "On" : "Off"}
          </Badge>
        </View>
        <View style={styles.actions}>
          <Button
            variant={pushOn ? "secondary" : "primary"}
            label={pushOn ? "Check again" : "Allow notifications"}
            loading={busy}
            onPress={async () => {
              setBusy(true);
              try {
                await refreshPush();
              } finally {
                setBusy(false);
              }
            }}
          />
          <Button variant="secondary" label="Phone notification settings" onPress={() => void openAppNotificationSettings()} />
          {Platform.OS === "android" ? (
            <Button
              variant="secondary"
              label="Roll call ringtone settings"
              icon={<BellRing size={16} color={colors.foreground} />}
              onPress={() => void openAlertChannelSettings(CHANNEL_ROLL_CALL)}
            />
          ) : null}
          <Button
            variant="ghost"
            label="Test a bus call (lock your phone)"
            onPress={() => void sendTestRingNotification().then((r) => setRingMsg(r.message))}
          />
        </View>
        {ringMsg ? <Alert tone="info">{ringMsg}</Alert> : null}
        {commuter && prefs.data ? (
          <>
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <Toggle
              label="Call me when my bus is 5 min away"
              description="On the way to campus, your phone rings like a call and a voice tells you when the bus will reach your stop. You always get a notification at 10 and 5 minutes."
              value={prefs.data.arrivalCall}
              onChange={(v) => setPref("arrivalCall", v)}
            />
          </>
        ) : null}
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        {prefs.data ? (
          <>
            <Toggle
              label="Email notifications"
              description={email ? `Which emails you get at ${email}.` : "Which emails you get."}
              value={prefs.data.allEmails}
              onChange={(v) => setPref("allEmails", v)}
            />
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
              {prefs.data.allEmails ? "Turn off a category to stop those emails and keep the others." : "Turn on email notifications to choose categories."}
            </Text>
            {(
              [
                ["notifDefault", "Default"],
                ["notifTrip", "Trip updates"],
                ["notifBilling", "Billing alerts"],
                ["notifGeneral", "General notices"],
              ] as const
            ).map(([key, label]) => (
              <Toggle key={key} label={label} value={prefs.data![key]} disabled={!prefs.data!.allEmails} onChange={(v) => setPref(key, v)} />
            ))}
          </>
        ) : prefs.isError ? (
          <Alert tone="warning">{prefs.error.message}</Alert>
        ) : (
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Loading email settings…</Text>
        )}
        {save.isError ? <Alert tone="danger">{save.error.message}</Alert> : null}
      </Card>
    </>
  );
}

function HelpCard() {
  const { colors } = useTheme();
  const to = usePortalHref();
  return (
    <View style={{ gap: SPACING.sm }}>
      <ListRow label="How it works" hint="Step-by-step help for every screen" icon={<HelpCircle size={18} color={colors.primary} />} onPress={() => router.push(to("help"))} />
      <ListRow label="Alerts" hint="Updates sent to you" icon={<Bell size={18} color={colors.primary} />} onPress={() => router.push(to("notifications"))} />
      <ListRow
        label="Privacy notice"
        hint="How CampusFleet uses your data"
        icon={<ShieldCheck size={18} color={colors.primary} />}
        onPress={() => void WebBrowser.openBrowserAsync(`${API_BASE_URL}/privacy/biometrics`).catch(() => Linking.openURL(`${API_BASE_URL}/privacy/biometrics`))}
      />
    </View>
  );
}

function AboutCard() {
  const { colors } = useTheme();
  const { state, currentVersion, checkNow, retryDownload, installReady } = useAppUpdate();
  const android = Platform.OS === "android";
  const status =
    state.phase === "checking"
      ? "Checking for updates…"
      : state.phase === "latest"
        ? `Up to date (version ${currentVersion}${runningUpdateLabel()})`
        : state.phase === "downloading"
          ? `Downloading version ${state.version}${state.progress != null ? ` (${Math.round(state.progress * 100)}%)` : ""}…`
          : state.phase === "ready"
            ? `Version ${state.version} is ready to install`
            : state.phase === "error"
              ? state.message
              : `Version ${currentVersion}${runningUpdateLabel()}`;
  return (
    <Card>
      <CardHeader icon={<Info size={20} color={colors.primary} />} title="About this app" subtitle={status} />
      {android ? (
        state.phase === "ready" ? (
          <Button label="Install update" onPress={() => void installReady()} />
        ) : state.phase === "error" ? (
          <Button variant="secondary" label="Try again" icon={<RefreshCw size={16} color={colors.foreground} />} onPress={() => void retryDownload()} />
        ) : (
          <Button
            variant="secondary"
            label="Check for updates"
            loading={state.phase === "checking" || state.phase === "downloading"}
            icon={<RefreshCw size={16} color={colors.foreground} />}
            onPress={() => void checkNow(true)}
          />
        )
      ) : (
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Updates come through the App Store.</Text>
      )}
    </Card>
  );
}

function DataCard({ exportExtra }: { exportExtra?: () => Promise<Record<string, unknown>> }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const doExport = async () => {
    setBusy(true);
    setError(null);
    try {
      const extra = exportExtra ? await exportExtra() : {};
      const payload = {
        exportedAt: new Date().toISOString(),
        user: { id: user?.id, name: user?.fullName, email: user?.email, role: user?.role },
        ...extra,
      };
      await Share.share({ title: "CampusFleet data", message: JSON.stringify(payload, null, 2) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not export your data.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader icon={<Download size={20} color={colors.primary} />} title="Your data" subtitle="Share a copy of your profile before deleting your account." />
      <Button variant="secondary" label="Export your data" loading={busy} onPress={() => void doExport()} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Card>
  );
}

function SignOutCard() {
  const { colors } = useTheme();
  const { signOut } = useAuth();
  const del = useDeleteAccount();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const confirmed = typed.trim().toUpperCase() === "DELETE";

  const askSignOut = () =>
    NativeAlert.alert("Sign out?", "Your saved pass and offline data on this phone are removed.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void signOut() },
    ]);

  const deleteAccount = () =>
    del.mutate(undefined, {
      onSuccess: () => {
        setOpen(false);
        NativeAlert.alert("Account deleted", "Your account and transit data were permanently deleted.");
        void signOut();
      },
    });

  return (
    <>
      <Button variant="secondary" label="Sign out" icon={<LogOut size={16} color={colors.foreground} />} onPress={askSignOut} />
      <Card style={{ borderColor: colors.dangerBorder }}>
        <CardHeader icon={<Trash2 size={20} color={colors.danger} />} title="Delete account" subtitle="This can't be undone." />
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
          Permanently erase your identity, transit allocations, seat reservations and boarding pass. There is no recovery once deleted.
        </Text>
        <Button
          variant="danger"
          label="Delete account…"
          onPress={() => {
            setTyped("");
            del.reset();
            setOpen(true);
          }}
        />
      </Card>
      <Sheet
        open={open}
        onClose={() => !del.isPending && setOpen(false)}
        title="Delete your account permanently?"
        footer={
          <View style={styles.actions}>
            <Button variant="danger" label="Permanently delete" disabled={!confirmed} loading={del.isPending} onPress={deleteAccount} />
            <Button variant="secondary" label="Cancel" disabled={del.isPending} onPress={() => setOpen(false)} />
          </View>
        }
      >
        <Alert tone="danger" title="These will be erased:">
          {"• Your identity, credentials and guardian details\n• Bus reservations, passes and seat allocations\n• Boarding history, stop preferences and RFID card links\n• You are signed out on all devices"}
        </Alert>
        <Field label="To confirm, type DELETE" hint={confirmed ? "Confirmed" : undefined}>
          <Input value={typed} onChangeText={setTyped} placeholder="DELETE" autoCapitalize="characters" autoCorrect={false} editable={!del.isPending} />
        </Field>
        {del.isError ? <Alert tone="danger">{del.error.message}</Alert> : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  who: { flexDirection: "row", alignItems: "center", gap: SPACING.lg },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.xs, marginTop: SPACING.xs },
  pushRow: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
  actions: { gap: SPACING.sm },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: SPACING.xs },
});
