import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert as NativeAlert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { Building2, Plus, Trash2 } from "lucide-react-native";
import { TransitMap, type TransitMapStop } from "@/components/TransitMap";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, SectionTitle } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

interface Campus {
  id: string;
  name: string;
  code: string;
  address?: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters?: number;
  isActive?: boolean;
}

export default function SuperAdminCampusesScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const isSuper = user?.role === "super_admin";

  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState("");
  const [lat, setLat] = useState("29.2209");
  const [lng, setLng] = useState("79.5145");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/campus");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setCampuses(Array.isArray(data.campuses) ? (data.campuses as Campus[]) : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const mapPins = useMemo<TransitMapStop[]>(
    () =>
      campuses
        .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude))
        .map((c) => ({
          id: c.id,
          name: c.name,
          latitude: c.latitude,
          longitude: c.longitude,
          isMine: c.id === editingId,
          badgeText: c.code,
        })),
    [campuses, editingId]
  );

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setCode("");
    setAddress("");
    setShowForm(false);
  };

  const openEdit = (c: Campus) => {
    setEditingId(c.id);
    setName(c.name);
    setCode(c.code);
    setAddress(c.address || "");
    setLat(String(c.latitude));
    setLng(String(c.longitude));
    setShowForm(true);
  };

  const save = async () => {
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (!name.trim() || !code.trim() || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setMsg({ tone: "danger", text: "Enter campus name, code, and valid latitude/longitude." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch("/api/campus", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          name: name.trim(),
          code: code.trim().toUpperCase(),
          address: address.trim(),
          latitude,
          longitude,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || data.message || "Could not save campus.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg({ tone: "success", text: editingId ? "Campus updated." : "Campus created." });
      resetForm();
      void load();
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const remove = (c: Campus) => {
    NativeAlert.alert("Delete campus?", `Delete ${c.name} (${c.code})?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const res = await apiFetch(`/api/campus?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.success) {
            setMsg({ tone: "danger", text: data.error || data.message || "Could not delete campus." });
            return;
          }
          setMsg({ tone: "success", text: `Deleted ${c.name}.` });
          void load();
        },
      },
    ]);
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
      <View style={[styles.mapWrap, { borderColor: colors.border }]}>
        <TransitMap
          stops={mapPins}
          onMapPress={
            showForm
              ? (c) => {
                  setLat(c.latitude.toFixed(6));
                  setLng(c.longitude.toFixed(6));
                }
              : undefined
          }
        />
      </View>

      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}

      {isSuper && !showForm ? (
        <Button
          variant="primary"
          label="Add campus"
          icon={<Plus size={17} color={colors.primaryForeground} />}
          onPress={() => {
            resetForm();
            setShowForm(true);
          }}
        />
      ) : null}

      {showForm ? (
        <Card>
          <SectionTitle>{editingId ? "Edit campus" : "New campus"}</SectionTitle>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
            Tap anywhere on the map above to drop the campus pin.
          </Text>
          <Field label="Name">
            <Input value={name} onChangeText={setName} placeholder="Campus name" />
          </Field>
          <Field label="Code">
            <Input value={code} onChangeText={setCode} placeholder="e.g. GEHU-BMT" autoCapitalize="characters" />
          </Field>
          <Field label="Address">
            <Input value={address} onChangeText={setAddress} placeholder="Street / City" />
          </Field>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Field label="Latitude">
                <Input value={lat} onChangeText={setLat} keyboardType="numeric" />
              </Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Longitude">
                <Input value={lng} onChangeText={setLng} keyboardType="numeric" />
              </Field>
            </View>
          </View>
          <View style={styles.row}>
            <Button variant="secondary" label="Cancel" onPress={resetForm} style={{ flex: 1 }} />
            <Button variant="primary" loading={busy} label="Save campus" onPress={() => void save()} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : null}

      {loading && !campuses.length ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 24 }} />
      ) : campuses.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Building2 size={26} color={colors.mutedForeground} />}
            title="No campuses yet"
            description="Add your first campus location above."
          />
        </Card>
      ) : (
        campuses.map((c) => (
          <Card key={c.id}>
            <View style={styles.row}>
              <Text style={[TYPE.sectionTitle, { flex: 1, color: colors.foreground }]}>{c.name}</Text>
              <Badge tone="brand">{c.code}</Badge>
            </View>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
              {[c.address, `${c.latitude.toFixed(4)}, ${c.longitude.toFixed(4)}`].filter(Boolean).join(" · ")}
            </Text>
            <View style={styles.row}>
              <Button variant="secondary" label="Edit" onPress={() => openEdit(c)} style={{ flex: 1 }} />
              {isSuper ? (
                <Button
                  variant="danger"
                  label="Delete"
                  icon={<Trash2 size={15} color={colors.danger} />}
                  onPress={() => remove(c)}
                  style={{ flex: 1 }}
                />
              ) : null}
            </View>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  mapWrap: { height: 220, borderRadius: RADII.card, overflow: "hidden", borderWidth: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
});
