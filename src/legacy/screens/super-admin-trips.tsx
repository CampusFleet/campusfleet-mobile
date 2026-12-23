import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { ArrowLeftRight, Plus } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, SectionTitle } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { formatRideDateLabel, to12h } from "@/lib/format";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

interface CampusOpt {
  id: string;
  name: string;
}

interface RiderOpt {
  id: string;
  full_name?: string;
  fullName?: string;
  email?: string;
}

interface TripRow {
  id?: string;
  title?: string;
  tripDate?: string;
  departureTime?: string;
  status?: string;
  originCampusName?: string;
  destinationCampusName?: string;
  busNumber?: number | null;
  riderCount?: number;
}

export default function SuperAdminTripsScreen() {
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const [campuses, setCampuses] = useState<CampusOpt[]>([]);
  const [students, setStudents] = useState<RiderOpt[]>([]);
  const [teachers, setTeachers] = useState<RiderOpt[]>([]);
  const [trips, setTrips] = useState<TripRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const [title, setTitle] = useState("");
  const [tripDate, setTripDate] = useState(new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10));
  const [departureTime, setDepartureTime] = useState("09:00");
  const [originCampusId, setOriginCampusId] = useState("");
  const [destinationCampusId, setDestinationCampusId] = useState("");
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [selectedTeachers, setSelectedTeachers] = useState<string[]>([]);
  const [riderQuery, setRiderQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/super-admin/trips");
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        const cList = Array.isArray(data.campuses) ? (data.campuses as CampusOpt[]) : [];
        setCampuses(cList);
        setStudents(Array.isArray(data.students) ? (data.students as RiderOpt[]) : []);
        setTeachers(Array.isArray(data.teachers) ? (data.teachers as RiderOpt[]) : []);
        setTrips(Array.isArray(data.trips) ? (data.trips as TripRow[]) : []);
        if (!originCampusId && cList[0]) setOriginCampusId(cList[0].id);
        if (!destinationCampusId && cList[1]) setDestinationCampusId(cList[1].id);
      }
    } finally {
      setLoading(false);
    }
  }, [originCampusId, destinationCampusId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = (list: string[], setList: (next: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const create = async () => {
    if (!title.trim() || !originCampusId || !destinationCampusId || originCampusId === destinationCampusId) {
      setMsg({ tone: "danger", text: "Enter a title and choose two different campuses." });
      return;
    }
    if (selectedStudents.length + selectedTeachers.length === 0) {
      setMsg({ tone: "danger", text: "Select at least one student or teacher." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch("/api/super-admin/trips", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          tripDate: tripDate.trim(),
          departureTime: departureTime.trim(),
          originCampusId,
          destinationCampusId,
          studentIds: selectedStudents,
          teacherIds: selectedTeachers,
          overrideMode: "SMART",
          rsvpRequired: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not schedule trip.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMsg({ tone: "success", text: "Inter-campus trip scheduled and invites queued." });
      setTitle("");
      setSelectedStudents([]);
      setSelectedTeachers([]);
      setShowCreate(false);
      void load();
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const q = riderQuery.trim().toLowerCase();
  const visibleStudents = students.filter((s) => !q || (s.full_name || s.fullName || "").toLowerCase().includes(q)).slice(0, 15);
  const visibleTeachers = teachers.filter((t) => !q || (t.full_name || t.fullName || "").toLowerCase().includes(q)).slice(0, 10);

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
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}

      <Button
        variant={showCreate ? "secondary" : "primary"}
        label={showCreate ? "Close form" : "Schedule inter-campus trip"}
        icon={!showCreate ? <Plus size={17} color={colors.primaryForeground} /> : undefined}
        onPress={() => setShowCreate((v) => !v)}
      />

      {showCreate ? (
        <Card>
          <SectionTitle>New campus-to-campus trip</SectionTitle>
          <Field label="Trip title">
            <Input value={title} onChangeText={setTitle} placeholder="e.g. Tech Fest Shuttle" />
          </Field>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Field label="Date (YYYY-MM-DD)">
                <Input value={tripDate} onChangeText={setTripDate} placeholder="2026-12-25" />
              </Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Departure (HH:MM)">
                <Input value={departureTime} onChangeText={setDepartureTime} placeholder="09:00" />
              </Field>
            </View>
          </View>

          <Field label="Origin campus">
            <View style={styles.chipWrap}>
              {campuses.map((c) => (
                <Pressable
                  key={`o-${c.id}`}
                  onPress={() => setOriginCampusId(c.id)}
                  style={[
                    styles.chip,
                    {
                      borderColor: originCampusId === c.id ? colors.primary : colors.border,
                      backgroundColor: originCampusId === c.id ? colors.brandSoft : colors.subtle,
                    },
                  ]}
                >
                  <Text style={[TYPE.labelStrong, { color: originCampusId === c.id ? colors.primary : colors.foreground }]}>
                    {c.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Field>

          <Field label="Destination campus">
            <View style={styles.chipWrap}>
              {campuses.map((c) => (
                <Pressable
                  key={`d-${c.id}`}
                  onPress={() => setDestinationCampusId(c.id)}
                  style={[
                    styles.chip,
                    {
                      borderColor: destinationCampusId === c.id ? colors.primary : colors.border,
                      backgroundColor: destinationCampusId === c.id ? colors.brandSoft : colors.subtle,
                    },
                  ]}
                >
                  <Text style={[TYPE.labelStrong, { color: destinationCampusId === c.id ? colors.primary : colors.foreground }]}>
                    {c.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Field>

          <Field label={`Riders selected (${selectedStudents.length} students, ${selectedTeachers.length} teachers)`}>
            <Input value={riderQuery} onChangeText={setRiderQuery} placeholder="Search students or teachers…" />
          </Field>

          <View style={styles.chipWrap}>
            {visibleStudents.map((s) => {
              const active = selectedStudents.includes(s.id);
              return (
                <Pressable
                  key={s.id}
                  onPress={() => toggle(selectedStudents, setSelectedStudents, s.id)}
                  style={[
                    styles.chip,
                    {
                      borderColor: active ? colors.primary : colors.border,
                      backgroundColor: active ? colors.brandSoft : colors.subtle,
                    },
                  ]}
                >
                  <Text style={[TYPE.labelStrong, { color: active ? colors.primary : colors.foreground }]}>
                    {s.full_name || s.fullName || s.email}
                  </Text>
                </Pressable>
              );
            })}
            {visibleTeachers.map((t) => {
              const active = selectedTeachers.includes(t.id);
              return (
                <Pressable
                  key={t.id}
                  onPress={() => toggle(selectedTeachers, setSelectedTeachers, t.id)}
                  style={[
                    styles.chip,
                    {
                      borderColor: active ? colors.info : colors.border,
                      backgroundColor: active ? colors.infoSoft : colors.subtle,
                    },
                  ]}
                >
                  <Text style={[TYPE.labelStrong, { color: active ? colors.info : colors.foreground }]}>
                    {t.full_name || t.fullName || t.email} (Staff)
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Button variant="primary" size="lg" block loading={busy} label="Create trip & send RSVPs" onPress={() => void create()} />
        </Card>
      ) : null}

      {loading && !trips.length ? (
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 24 }} />
      ) : !trips.length ? (
        <Card>
          <EmptyState
            icon={<ArrowLeftRight size={26} color={colors.mutedForeground} />}
            title="No inter-campus trips yet"
            description="Schedule occasional shuttles between campuses above."
          />
        </Card>
      ) : (
        trips.map((t, i) => (
          <Card key={t.id || i}>
            <View style={styles.row}>
              <Text style={[TYPE.sectionTitle, { flex: 1, color: colors.foreground }]}>
                {t.title || "Inter-campus trip"}
              </Text>
              <Badge tone="brand">{t.status || "Scheduled"}</Badge>
            </View>
            <Text style={[TYPE.body, { fontSize: 13, color: colors.mutedForeground }]}>
              {[
                t.originCampusName && t.destinationCampusName
                  ? `${t.originCampusName} → ${t.destinationCampusName}`
                  : null,
                t.tripDate ? formatRideDateLabel(t.tripDate) || t.tripDate : null,
                to12h(t.departureTime),
                t.busNumber != null ? `Bus ${t.busNumber}` : null,
                t.riderCount != null ? `${t.riderCount} riders` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    borderWidth: 1,
    justifyContent: "center",
  },
});
