import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { Users } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Input, SectionTitle } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { formatRoleLabel } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

interface DirectoryUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
  campusId?: string | null;
  campus?: string | null;
}

interface CampusItem {
  id: string;
  name: string;
}

const ROLE_OPTIONS_BY_ACTOR: Record<string, string[]> = {
  super_admin: ["super_admin", "admin", "developer", "student"],
  admin: ["transport_engineer", "transport_admin", "transport_manager", "teacher", "driver", "conductor", "student"],
  transport_admin: ["transport_manager", "teacher", "driver", "conductor", "student"],
};

export default function AdminUsersScreen() {
  const { user: me } = useAuth();
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [campuses, setCampuses] = useState<CampusItem[]>([]);
  const [gaps, setGaps] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<DirectoryUser | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/admin/users");
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.users)) {
        setUsers(data.users as DirectoryUser[]);
        setCampuses(Array.isArray(data.campuses) ? (data.campuses as CampusItem[]) : []);
        if (Array.isArray(data.gaps)) {
          setGaps(
            data.gaps
              .map((g: unknown) =>
                typeof g === "string"
                  ? g
                  : g && typeof g === "object" && "message" in g
                    ? String((g as { message: string }).message)
                    : ""
              )
              .filter(Boolean)
          );
        } else {
          setGaps([]);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users.slice(0, 80);
    return users
      .filter(
        (u) =>
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.role.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [users, query]);

  const grantable = ROLE_OPTIONS_BY_ACTOR[me?.role || ""] || [];

  const updateRole = async (target: DirectoryUser, nextRole: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch("/api/admin/update-role", {
        method: "POST",
        body: JSON.stringify({ userId: target.id, role: nextRole, campusId: target.campusId || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not update role.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg({ tone: "success", text: `${target.fullName} updated to ${formatRoleLabel(nextRole)}.` });
      setEditing(null);
      void load();
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const assignCampus = async (target: DirectoryUser, campusId: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch("/api/super-admin/user-campus", {
        method: "POST",
        body: JSON.stringify({ userId: target.id, campusId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not assign campus.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg({ tone: "success", text: `Updated campus for ${target.fullName}.` });
      setEditing(null);
      void load();
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.primary} />
      }
    >
      {gaps.map((g, i) => (
        <Alert key={i} tone="warning">{g}</Alert>
      ))}
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}

      <Input value={query} onChangeText={setQuery} placeholder="Search name, email, or role…" />

      {loading && !users.length ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users size={26} color={colors.mutedForeground} />}
            title="No accounts found"
            description="Adjust your search or pull down to refresh."
          />
        </Card>
      ) : (
        filtered.map((u) => (
          <Card key={u.id}>
            <View style={styles.topRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                  {u.fullName}
                </Text>
                <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                  {u.email}
                </Text>
              </View>
              <Badge tone="brand">{formatRoleLabel(u.role)}</Badge>
            </View>
            <View style={styles.metaRow}>
              <Text style={[TYPE.label, { color: colors.mutedForeground, flex: 1 }]}>
                Campus: {u.campus || "Unassigned"}
              </Text>
              {u.id !== me?.id && grantable.length > 0 ? (
                <Button variant="secondary" label="Manage" onPress={() => setEditing(u)} />
              ) : null}
            </View>
          </Card>
        ))
      )}

      <Modal visible={Boolean(editing)} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
          <View style={[styles.sheet, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
            <Text style={[TYPE.pageTitle, { fontSize: 19, color: colors.foreground }]}>
              {editing?.fullName}
            </Text>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{editing?.email}</Text>

            <SectionTitle>Change role</SectionTitle>
            <View style={styles.chipWrap}>
              {grantable.map((r) => (
                <Pressable
                  key={r}
                  disabled={busy}
                  onPress={() => editing && void updateRole(editing, r)}
                  style={[
                    styles.chip,
                    {
                      borderColor: editing?.role === r ? colors.primary : colors.border,
                      backgroundColor: editing?.role === r ? colors.brandSoft : colors.subtle,
                    },
                  ]}
                >
                  <Text style={[TYPE.labelStrong, { color: editing?.role === r ? colors.primary : colors.foreground }]}>
                    {formatRoleLabel(r)}
                  </Text>
                </Pressable>
              ))}
            </View>

            {me?.role === "super_admin" && campuses.length > 0 ? (
              <>
                <SectionTitle>Assign campus</SectionTitle>
                <View style={styles.chipWrap}>
                  {campuses.map((c) => (
                    <Pressable
                      key={c.id}
                      disabled={busy}
                      onPress={() => editing && void assignCampus(editing, c.id)}
                      style={[
                        styles.chip,
                        {
                          borderColor: editing?.campusId === c.id ? colors.primary : colors.border,
                          backgroundColor: editing?.campusId === c.id ? colors.brandSoft : colors.subtle,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPE.labelStrong,
                          { color: editing?.campusId === c.id ? colors.primary : colors.foreground },
                        ]}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}

            <Button variant="secondary" label="Close" onPress={() => setEditing(null)} />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  topRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  backdrop: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    borderTopWidth: 1,
    padding: 20,
    gap: 12,
  },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    borderWidth: 1,
    justifyContent: "center",
  },
});
