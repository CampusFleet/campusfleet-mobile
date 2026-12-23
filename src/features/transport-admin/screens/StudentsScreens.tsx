/**
 * Students and passes (web /transport-admin/academics/students, StaffStudentsView): searchable list with filter
 * chips; student detail with class, stop, emergency contact, RFID card (when RFID boarding is on), suspend /
 * restore transport, move to another class, replace the pass photo with the phone camera.
 * PATCH /api/transport-admin/students/:id/access, PATCH /api/students/:id/class, POST /api/students/:id/portrait.
 */
import { useMemo, useState } from "react";
import { router, Stack } from "expo-router";
import { Alert as RNAlert, Image, Linking, Text, View } from "react-native";
import { Camera, GraduationCap } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { usePortalHref } from "@/navigation/hrefs";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction, useClientState, useFleetSettings } from "../api";
import { Avatar } from "../components/Avatar";
import { CameraCapture, type CapturedPhoto } from "../components/CameraCapture";
import { Chips, errorText, KeyValue, OptionPicker, SearchField, useFlash, usePaged } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import type { Student } from "../types";
import { useClasses } from "./ClassesScreens";

type Filter = "ALL" | "ACTIVE" | "SUSPENDED" | "NO_PHOTO" | "UNPAID";

function badges(s: Student, rfidOn: boolean) {
  const out: Array<{ tone: "red" | "green" | "blue" | "neutral" | "amber"; text: string }> = [];
  out.push(s.transportAccessSuspended ? { tone: "red", text: "Suspended" } : { tone: "green", text: "Active" });
  if (rfidOn) out.push(s.rfidCardId ? { tone: "blue", text: `Card ${s.rfidCardId}` } : { tone: "neutral", text: "No RFID card" });
  if (!s.photoUrl || !s.photoUrl.trim()) out.push({ tone: "red", text: "Photo missing" });
  if (!s.hasActiveSubscription) out.push({ tone: "amber", text: "No active pass" });
  return out;
}

export function StudentsScreen() {
  const { colors } = useTheme();
  const to = usePortalHref();
  const cs = useClientState();
  const settings = useFleetSettings();
  const rfidOn = Boolean(settings.data?.validationLocks?.rfid);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const unique = useMemo(() => {
    const m = new Map<string, Student>();
    for (const s of cs.data?.students || []) if (s.id && !m.has(s.id)) m.set(s.id, s);
    return Array.from(m.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [cs.data]);
  const match = (s: Student, f: Filter) =>
    f === "ALL" || (f === "ACTIVE" && !s.transportAccessSuspended) || (f === "SUSPENDED" && s.transportAccessSuspended) || (f === "NO_PHOTO" && !s.photoUrl) || (f === "UNPAID" && !s.hasActiveSubscription);
  const shown = unique.filter((s) => match(s, filter) && (!q.trim() || `${s.fullName} ${s.email || ""} ${s.studentIdCode || ""} ${s.department || ""} ${s.className || ""}`.toLowerCase().includes(q.trim().toLowerCase())));
  const paged = usePaged(shown, 40);
  const stopName = (id: string) => cs.data?.stops.find((st) => st.id === id)?.name || "Stop not set";
  return (
    <Screen onRefresh={() => Promise.all([cs.refetch(), settings.refetch()])}>
      <Text style={[TYPE.body, { color: colors.mutedForeground }]}>Class, pickup stop, emergency contact, pass photo and transport access for each student.</Text>
      <SearchField value={q} onChange={setQ} placeholder="Name, email, student ID or class" label="Search students" />
      <Chips<Filter>
        label="Filter students"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "ALL", label: "All", count: unique.length },
          { value: "ACTIVE", label: "Active", count: unique.filter((s) => match(s, "ACTIVE")).length },
          { value: "SUSPENDED", label: "Suspended", count: unique.filter((s) => match(s, "SUSPENDED")).length },
          { value: "UNPAID", label: "No active pass", count: unique.filter((s) => match(s, "UNPAID")).length },
          { value: "NO_PHOTO", label: "Photo missing", count: unique.filter((s) => match(s, "NO_PHOTO")).length },
        ]}
      />
      <QueryState query={cs}>
        {() =>
          shown.length === 0 ? (
            <Card>
              <EmptyState icon={<GraduationCap size={22} color={colors.mutedForeground} />} title="No students found" description={unique.length ? "Try another search or filter." : "Students appear here after they sign up."} />
            </Card>
          ) : (
            <>
              {paged.items.map((s) => (
                <Card key={s.id}>
                  <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                    <Avatar name={s.fullName} uri={s.photoUrl} size={48} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]} numberOfLines={1}>
                        {s.fullName}
                      </Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                        {[s.studentIdCode ? `ID ${s.studentIdCode}` : null, s.className || "Class not set"].filter(Boolean).join(" · ")}
                      </Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
                        {stopName(s.primaryStopId)}
                      </Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {badges(s, rfidOn).map((b) => (
                      <Badge key={b.text} tone={b.tone}>
                        {b.text}
                      </Badge>
                    ))}
                  </View>
                  <Button variant="secondary" label="Open" onPress={() => router.push(to(`academics/students/${encodeURIComponent(s.id)}`))} />
                </Card>
              ))}
              {paged.more}
            </>
          )
        }
      </QueryState>
    </Screen>
  );
}

export function StudentDetailScreen({ studentId }: { studentId: string }) {
  const { colors } = useTheme();
  const cs = useClientState();
  const classes = useClasses();
  const settings = useFleetSettings();
  const [flash, show] = useFlash();
  const [classOpen, setClassOpen] = useState(false);
  const [classId, setClassId] = useState("");
  const [camera, setCamera] = useState(false);
  const [photo, setPhoto] = useState<CapturedPhoto | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const inv = { clientState: true, invalidate: [taKeys.classes] };
  const access = useAction((suspended: boolean) => api.patch(`/api/transport-admin/students/${encodeURIComponent(studentId)}/access`, { suspended }), inv);
  const move = useAction((id: string) => api.patch<any>(`/api/students/${encodeURIComponent(studentId)}/class`, { classId: id }), inv);
  const portrait = useAction((dataUrl: string) => api.post<{ photoUrl?: string }>(`/api/students/${encodeURIComponent(studentId)}/portrait`, { portrait: dataUrl }), inv);
  const s = cs.data?.students.find((x) => x.id === studentId) || null;
  const rfidOn = Boolean(settings.data?.validationLocks?.rfid);
  const toggle = () => {
    if (!s) return;
    const suspend = !s.transportAccessSuspended;
    const go = () =>
      access.mutate(suspend, {
        onSuccess: () => show(`Transport access for ${s.fullName} ${suspend ? "suspended" : "restored"}.`),
        onError: (e) => show(errorText(e, "Could not change transport access."), "danger"),
      });
    if (!suspend) return go();
    RNAlert.alert(`Suspend ${s.fullName}'s transport access?`, "Their bus pass and boarding checks stop working at the bus door until you restore access.", [
      { text: "Cancel", style: "cancel" },
      { text: "Suspend access", style: "destructive", onPress: go },
    ]);
  };
  return (
    <Screen onRefresh={() => Promise.all([cs.refetch(), classes.refetch()])}>
      {flash}
      <QueryState query={cs}>
        {(d) =>
          !s ? (
            <Card>
              <EmptyState icon={<GraduationCap size={22} color={colors.mutedForeground} />} title="Student not found" description="They may have left your campus." />
            </Card>
          ) : (
            <>
              <Stack.Screen options={{ title: s.fullName }} />
              <View style={{ alignItems: "center", gap: 8 }}>
                <Avatar name={s.fullName} uri={s.photoUrl} size={96} />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
                  {badges(s, rfidOn).map((b) => (
                    <Badge key={b.text} tone={b.tone}>
                      {b.text}
                    </Badge>
                  ))}
                </View>
              </View>
              <Card>
                <KeyValue
                  rows={[
                    ["Student ID", s.studentIdCode || "Not set"],
                    ["Email", s.email || "Not set"],
                    ["Phone", s.phone || "Not set"],
                    ["Class", s.className || "Not set"],
                    ["Department", s.department || "Not set"],
                    ["Pickup stop", d.stops.find((st) => st.id === s.primaryStopId)?.name || "Not set"],
                    ["Route", d.routes.find((r) => r.id === s.primaryRouteId)?.name || "Not set"],
                    ["Fee zone", s.zoneCode || "Not set"],
                    ["Payment", s.paymentStatus ? s.paymentStatus.replace(/_/g, " ").toLowerCase() : "Not set"],
                    [
                      "Emergency contact",
                      s.emergencyContact?.name || s.emergencyContact?.phone
                        ? `${s.emergencyContact?.name || "Name not set"}${s.emergencyContact?.relationship ? ` (${s.emergencyContact.relationship})` : ""}${s.emergencyContact?.phone ? ` · ${s.emergencyContact.phone}` : ""}`
                        : "Not set",
                    ],
                  ]}
                />
                {s.emergencyContact?.phone ? <Button variant="secondary" label={`Call emergency contact`} onPress={() => void Linking.openURL(`tel:${s.emergencyContact!.phone}`)} /> : null}
              </Card>
              <Button variant={s.transportAccessSuspended ? "success" : "danger"} label={s.transportAccessSuspended ? "Restore transport" : "Suspend transport"} loading={access.isPending} onPress={toggle} />
              <Button variant="secondary" label="Move to another class" onPress={() => (setClassId(s.classId || ""), setSheetError(null), setClassOpen(true))} />
              <Button variant="secondary" label="Replace pass photo" icon={<Camera size={16} color={colors.foreground} />} onPress={() => (setPhoto(null), setCamera(true))} />
              {s.photoLocked ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>The pass photo is locked so students cannot share passes or swap ID cards. Only staff can replace it.</Text> : null}
            </>
          )
        }
      </QueryState>

      <FormSheet
        open={classOpen}
        title="Move to another class"
        onClose={() => setClassOpen(false)}
        primaryLabel="Save class"
        primaryLoading={move.isPending}
        onPrimary={() =>
          move.mutate(classId, {
            onSuccess: () => {
              setClassOpen(false);
              show(`${s?.fullName} moved to ${classes.data?.find((c) => c.id === classId)?.name || "no class"}.`);
            },
            onError: (e) => setSheetError(errorText(e, "Could not update the student's class.")),
          })
        }
      >
        {sheetError ? <Alert tone="danger">{sheetError}</Alert> : null}
        <OptionPicker
          label="Class"
          value={classId}
          onChange={setClassId}
          searchable
          options={[{ value: "", label: "No class" }, ...(classes.data || []).map((c) => ({ value: c.id, label: c.name, hint: [c.course, c.year, c.section ? `Sec ${c.section}` : ""].filter(Boolean).join(" · ") }))]}
        />
      </FormSheet>

      <CameraCapture
        open={camera}
        title="Pass photo"
        facing="back"
        onClose={() => setCamera(false)}
        onCaptured={(p) => {
          setCamera(false);
          setSheetError(null);
          setPhoto(p);
        }}
      />
      <FormSheet
        open={photo != null}
        title="Use this pass photo?"
        onClose={() => setPhoto(null)}
        primaryLabel="Save photo"
        primaryLoading={portrait.isPending}
        onPrimary={() => {
          if (!photo) return;
          const dataUrl = `data:image/jpeg;base64,${photo.base64}`;
          if (dataUrl.length > 900_000) return setSheetError("The photo is too large. Take it again a little further away.");
          portrait.mutate(dataUrl, {
            onSuccess: () => {
              setPhoto(null);
              show(`Pass photo for ${s?.fullName} updated.`);
            },
            onError: (e) => setSheetError(errorText(e, "Could not update the photo.")),
          });
        }}
        footer={<Button variant="secondary" label="Take again" onPress={() => (setPhoto(null), setCamera(true))} />}
      >
        {sheetError ? <Alert tone="danger">{sheetError}</Alert> : null}
        {photo ? <Image source={{ uri: photo.uri }} style={{ width: "100%", aspectRatio: photo.width && photo.height ? photo.width / photo.height : 0.75, borderRadius: 16 }} accessibilityLabel="New pass photo" /> : null}
        <Alert tone="info">The face must be clear and in front of a plain background. The student's boarding photo changes at once.</Alert>
      </FormSheet>
    </Screen>
  );
}
