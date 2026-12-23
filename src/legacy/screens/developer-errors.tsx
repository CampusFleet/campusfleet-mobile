import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Bug } from "lucide-react-native";
import { Badge, Button, Card, EmptyState, Segmented } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

interface ErrorGroup {
  fingerprint: string;
  kind: "server" | "client";
  message: string;
  path: string | null;
  lastSeen: string;
  count: number;
  status: "open" | "fixed" | "ignored";
}

export default function DeveloperErrorsScreen() {
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [filter, setFilter] = useState<"open" | "fixed" | "ignored">("open");
  const [groups, setGroups] = useState<ErrorGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyFp, setBusyFp] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/developer/errors?status=${filter}&days=14`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setGroups(Array.isArray(data.groups) ? (data.groups as ErrorGroup[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (fingerprint: string, status: "open" | "fixed" | "ignored") => {
    setBusyFp(fingerprint);
    try {
      const res = await apiFetch("/api/developer/errors", {
        method: "PATCH",
        body: JSON.stringify({ fingerprint, status }),
      });
      if (res.ok) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setGroups((prev) => prev.filter((g) => g.fingerprint !== fingerprint));
      }
    } finally {
      setBusyFp(null);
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
      <Segmented
        options={[
          { value: "open", label: "Open" },
          { value: "fixed", label: "Fixed" },
          { value: "ignored", label: "Ignored" },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {loading && !groups.length ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
      ) : !groups.length ? (
        <Card>
          <EmptyState
            icon={<Bug size={26} color={colors.mutedForeground} />}
            title={`No ${filter} errors`}
            description="Pull down to refresh the error inbox."
          />
        </Card>
      ) : (
        groups.map((g) => (
          <Card key={g.fingerprint}>
            <View style={styles.topRow}>
              <Badge tone="brand">{g.kind === "server" ? "Server" : "Browser"}</Badge>
              <Badge tone="red">{g.count}×</Badge>
            </View>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{g.message}</Text>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
              {[g.path, new Date(g.lastSeen).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <View style={styles.btnRow}>
              {filter !== "fixed" ? (
                <Button
                  variant="success"
                  disabled={busyFp === g.fingerprint}
                  label="Mark fixed"
                  onPress={() => void setStatus(g.fingerprint, "fixed")}
                  style={{ flex: 1 }}
                />
              ) : null}
              {filter !== "ignored" ? (
                <Button
                  variant="secondary"
                  disabled={busyFp === g.fingerprint}
                  label="Ignore"
                  onPress={() => void setStatus(g.fingerprint, "ignored")}
                  style={{ flex: 1 }}
                />
              ) : (
                <Button
                  variant="secondary"
                  disabled={busyFp === g.fingerprint}
                  label="Reopen"
                  onPress={() => void setStatus(g.fingerprint, "open")}
                  style={{ flex: 1 }}
                />
              )}
            </View>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 4 },
});
