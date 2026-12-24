/**
 * Inter-campus trips (web: /super-admin/trips, components/super-admin/SuperAdminInterCampusTripsView.tsx).
 * Schedule a campus-to-campus shuttle (optional return leg on the same or a later day), choose riders, see the
 * automatic route / bus convoy / crew / daily-ride override preview, then schedule. RSVP invitations go out by
 * email and in the app, and the bus right-sizes at the cutoff. Edit riders or cancel scheduled trips.
 */
import { useEffect, useMemo, useState } from "react";
import { Alert as RNAlert, Text, View } from "react-native";
import { router } from "expo-router";
import { ArrowLeftRight, ArrowRight, Bus, Calendar, Clock, GraduationCap, Plus, Route as RouteIcon, Sparkles, Trash2, UserCheck, Users, X } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen, Segmented, Skeleton, Stat, type Tone, WithInfo } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { to12h } from "@/lib/format";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { DayField, TimeField } from "@/features/admin/shared/DateFields";
import { CheckRow, InfoLine, Muted, SearchInput, SelectField, Sheet, StatCell, StatGrid, ToggleRow, errorText, formatDateTime, formatDay, isDay, isHm, todayIst, useNotice } from "@/features/admin/shared/ui";
import { useCancelTrip, useCreateTrip, useTripPreview, useTripsWorkspace, useUpdateTripRiders, type PreviewInput } from "../api";
import type { AllocationPreview, InterCampusTrip, TripWrite, Workspace } from "../schemas";
import { MAX_INTER_CAMPUS_SPAN_DAYS, addDaysToDate, defaultKeepBusBetweenDays, diffDays } from "./dates";

const STATUS: Record<string, { label: string; tone: Tone }> = {
  SCHEDULED: { label: "Scheduled", tone: "blue" },
  IN_PROGRESS: { label: "In progress", tone: "green" },
  COMPLETED: { label: "Completed", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "red" },
  DELAYED: { label: "Delayed", tone: "amber" },
};

type Filter = "ALL" | "UPCOMING" | "COMPLETED" | "CANCELLED";
type RoleFilter = "ALL" | "STUDENT" | "TEACHER";

interface Rider {
  kind: "STUDENT" | "TEACHER";
  id: string;
  fullName: string;
  subtitle: string;
  campusId: string | null;
}

const t12 = (t: string | null | undefined) => to12h(t) ?? "Not set";

function useRiders(data: Workspace): Rider[] {
  return useMemo(() => {
    const name = new Map(data.campuses.map((c) => [c.id, c.name]));
    const out: Rider[] = [];
    for (const s of data.students) {
      const parts = [s.code ? `ID ${s.code}` : null, s.department || null, s.semester ? `Sem ${s.semester}` : null, s.campusId ? name.get(s.campusId) : null].filter(Boolean);
      out.push({ kind: "STUDENT", id: s.id, fullName: s.fullName, subtitle: parts.join(" · ") || s.email || "Student", campusId: s.campusId ?? null });
    }
    for (const t of data.teachers) {
      const parts = ["Teacher", t.campusId ? name.get(t.campusId) : null, t.email].filter(Boolean);
      out.push({ kind: "TEACHER", id: t.id, fullName: t.fullName, subtitle: parts.join(" · "), campusId: t.campusId ?? null });
    }
    return out;
  }, [data.students, data.teachers, data.campuses]);
}

export function TripsScreen() {
  const query = useTripsWorkspace();
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryState query={query} skeleton={<Skeleton lines={4} height={140} />}>
        {(data) => <Trips data={data} />}
      </QueryState>
    </Screen>
  );
}

function Trips({ data }: { data: Workspace }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const notice = useNotice(9000);
  const cancel = useCancelTrip();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<InterCampusTrip | null>(null);
  const notEnough = data.campuses.length < 2;

  const stats = useMemo(() => {
    const active = data.trips.filter((t) => t.status !== "CANCELLED");
    const upcoming = active.filter((t) => ["SCHEDULED", "DELAYED", "IN_PROGRESS"].includes(t.status)).length;
    const riders = active.reduce((a, t) => a + t.totalRiders, 0);
    const buses = new Set(active.filter((t) => t.status === "SCHEDULED" || t.status === "IN_PROGRESS").map((t) => t.busId).filter(Boolean)).size;
    return { upcoming, riders, buses };
  }, [data.trips]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.trips.filter((t) => {
      if (filter === "UPCOMING" && !["SCHEDULED", "DELAYED", "IN_PROGRESS"].includes(t.status)) return false;
      if (filter === "COMPLETED" && t.status !== "COMPLETED") return false;
      if (filter === "CANCELLED" && t.status !== "CANCELLED") return false;
      if (!s) return true;
      return [t.title, t.originCampusName, t.destinationCampusName, t.routeName, t.busNumber ? `bus ${t.busNumber}` : "", ...t.studentNames, ...t.teacherNames].join(" ").toLowerCase().includes(s);
    });
  }, [data.trips, filter, q]);

  const confirmCancel = (trip: InterCampusTrip) => {
    const paired = trip.tripLeg !== "SINGLE" && Boolean(trip.pairedTripDate);
    RNAlert.alert(
      paired ? `Cancel round trip "${trip.title}"?` : `Cancel "${trip.title}"?`,
      paired
        ? "Both the outbound and return legs will be cancelled, eligible regular daily rides whose booking cutoff hasn't passed will be restored, and riders and crew will be notified."
        : `${trip.totalRiders} assigned rider(s) and the crew will be notified, eligible regular daily rides will be restored, and ${trip.busNumber ? `Bus ${trip.busNumber}` : "the bus"} returns to the available fleet.`,
      [
        { text: "Keep trip", style: "cancel" },
        {
          text: paired ? "Cancel round trip" : "Cancel trip",
          style: "destructive",
          onPress: () =>
            cancel.mutate(
              { id: trip.id, reason: "Cancelled by Super Admin", applyToPairedLeg: paired },
              {
                onSuccess: (res: TripWrite) => {
                  const restored = (res.restored?.studentsRestored ?? 0) + (res.restored?.teachersRestored ?? 0);
                  const emails = res.emailsQueued ? ` ${res.emailsQueued} cancellation email(s) queued.` : "";
                  notice.show("success", restored > 0 ? `Inter-campus trip cancelled. Restored ${restored} eligible regular daily ride(s).${emails}` : `Inter-campus trip cancelled.${emails}`);
                },
                onError: (e) => notice.show("danger", errorText(e, "Could not cancel trip.")),
              }
            ),
        },
      ]
    );
  };

  return (
    <>
      <View style={{ gap: SPACING.xs }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>Inter-campus trips</Text>
        <WithInfo label="Inter-campus trips" info={{ text: "The app picks the best route, bus and crew for each trip." }}>
          <Muted>Occasional shuttles between campuses for students and teachers.</Muted>
        </WithInfo>
      </View>
      {notice.node}
      {!data.ready ? (
        <Alert tone="warning" title="Database update needed">
          Inter-campus trip scheduling needs the inter-campus trip, return date and convoy migrations on the server. Ask the developer to run them.
        </Alert>
      ) : null}
      {data.ready && notEnough ? (
        <Alert tone="info" title="Add a second campus first">
          Campus-to-campus trips connect two different campuses. Add another campus under Campuses to get started.
        </Alert>
      ) : null}
      <View style={{ flexDirection: "row", gap: SPACING.sm }}>
        <Button label="Schedule trip" style={{ flex: 1 }} disabled={!data.ready || notEnough} icon={<Plus size={18} color={colors.primaryForeground} />} onPress={() => setCreating(true)} />
        <Button variant="secondary" label="Routes" style={{ flex: 1 }} icon={<RouteIcon size={16} color={colors.foreground} />} onPress={() => router.push(to("routes"))} />
      </View>
      <StatGrid>
        <StatCell>
          <Stat label="Upcoming trips" value={stats.upcoming} />
        </StatCell>
        <StatCell>
          <Stat label="Assigned riders" value={stats.riders} />
        </StatCell>
        <StatCell>
          <Stat label="Fleet buses used" value={stats.buses} />
        </StatCell>
      </StatGrid>
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: "ALL", label: `All (${data.trips.length})` },
          { value: "UPCOMING", label: "Upcoming" },
          { value: "COMPLETED", label: "Done" },
          { value: "CANCELLED", label: "Cancelled" },
        ]}
      />
      <SearchInput value={q} onChangeText={setQ} placeholder="Title, campus, bus or person" />

      {shown.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ArrowLeftRight size={24} color={colors.mutedForeground} />}
            title={data.trips.length === 0 ? "No inter-campus trips yet" : "No trips match"}
            description={data.trips.length === 0 ? "Schedule an occasional shuttle to move students and teachers between two campuses." : "Clear the search or switch the status filter."}
          />
        </Card>
      ) : (
        shown.map((t) => <TripCard key={t.id} trip={t} cancelling={cancel.isPending && cancel.variables?.id === t.id} onEdit={() => setEditing(t)} onCancel={() => confirmCancel(t)} />)
      )}

      {creating ? (
        <ScheduleSheet
          data={data}
          onClose={() => setCreating(false)}
          onDone={(t) => {
            setCreating(false);
            notice.show("success", t);
          }}
        />
      ) : null}
      {editing ? (
        <EditRidersSheet
          data={data}
          trip={editing}
          onClose={() => setEditing(null)}
          onDone={(t) => {
            setEditing(null);
            notice.show("success", t);
          }}
        />
      ) : null}
    </>
  );
}

function TripCard({ trip, cancelling, onEdit, onCancel }: { trip: InterCampusTrip; cancelling: boolean; onEdit: () => void; onCancel: () => void }) {
  const { colors } = useTheme();
  const st = STATUS[trip.status] ?? { label: trip.status, tone: "neutral" as Tone };
  const canModify = trip.status === "SCHEDULED" || trip.status === "DELAYED";
  return (
    <Card>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Badge tone={st.tone} dot={trip.status === "IN_PROGRESS"}>
          {st.label}
        </Badge>
        {trip.tripLeg === "OUTBOUND" ? <Badge tone="blue">Round trip · Outbound</Badge> : null}
        {trip.tripLeg === "RETURN" ? <Badge tone="blue">Return leg</Badge> : null}
        {trip.convoySize > 1 ? <Badge>{`Bus ${trip.convoyIndex} of ${trip.convoySize}`}</Badge> : null}
        {trip.holdFleetUntilDate && trip.holdFleetUntilDate > trip.tripDate ? <Badge tone="amber">{`Bus held to ${formatDay(trip.holdFleetUntilDate)}`}</Badge> : null}
        <Badge icon={<Calendar size={12} color={colors.mutedForeground} />}>{formatDay(trip.tripDate)}</Badge>
      </View>
      <Text style={[TYPE.sectionTitle, { color: colors.foreground }]}>{trip.title}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{trip.originCampusName}</Text>
        <ArrowRight size={14} color={colors.mutedForeground} />
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{trip.destinationCampusName}</Text>
      </View>
      <InfoLine label="Window" value={`${t12(trip.departureTime)}${trip.arrivalTime ? ` → ${t12(trip.arrivalTime)}` : ""}`} />
      <InfoLine label="Bus" value={trip.busNumber ? `Bus ${trip.busNumber}${trip.busCapacity ? ` (${trip.totalRiders}/${trip.busCapacity})` : ""}` : "Unassigned"} />
      <InfoLine label="Route" value={trip.routeName || "Not set"} />
      <InfoLine label="Crew" value={`${trip.driverName || "Driver not set"}${trip.conductorName ? ` · ${trip.conductorName}` : ""}`} />
      {trip.pairedTripDate ? (
        <InfoLine
          label={trip.tripLeg === "RETURN" ? "Outbound" : "Return"}
          value={`${formatDay(trip.pairedTripDate)} · ${t12(trip.pairedDepartureTime)}${trip.pairedBusNumber ? ` · Bus ${trip.pairedBusNumber}` : ""}`}
        />
      ) : null}
      <View style={{ flexDirection: "row", gap: SPACING.md }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <GraduationCap size={14} color={colors.mutedForeground} />
          <Muted>{trip.studentIds.length} student(s)</Muted>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Users size={14} color={colors.mutedForeground} />
          <Muted>{trip.teacherIds.length} teacher(s)</Muted>
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {trip.teacherNames.slice(0, 3).map((n, i) => (
          <Badge key={`t${i}`} tone="blue">{`${n} (Teacher)`}</Badge>
        ))}
        {trip.studentNames.slice(0, 3).map((n, i) => (
          <Badge key={`s${i}`}>{n}</Badge>
        ))}
        {trip.totalRiders > 6 ? <Badge>{`+${trip.totalRiders - 6} more`}</Badge> : null}
      </View>
      {trip.rsvpRequired ? (
        <View style={{ padding: SPACING.md, borderRadius: RADII.control, backgroundColor: colors.subtle, gap: 6 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Badge tone="green">{`${trip.rsvpCounts.accepted} accepted`}</Badge>
            <Badge tone="blue">{`${trip.rsvpCounts.invited} pending`}</Badge>
            {trip.rsvpCounts.declined > 0 ? <Badge tone="red">{`${trip.rsvpCounts.declined} declined`}</Badge> : null}
            {trip.rsvpCounts.expired > 0 ? <Badge>{`${trip.rsvpCounts.expired} expired`}</Badge> : null}
          </View>
          {trip.rsvpCutoffAt && !trip.rsvpOptimizedAt ? <Muted>RSVP cutoff: {formatDateTime(trip.rsvpCutoffAt)} IST</Muted> : null}
          {trip.rsvpOptimizationNote ? <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{trip.rsvpOptimizationNote}</Text> : null}
          {trip.emailCounts.sent + trip.emailCounts.pending + trip.emailCounts.failed > 0 ? (
            <Muted>
              Emails: {trip.emailCounts.sent} sent
              {trip.emailCounts.pending ? ` · ${trip.emailCounts.pending} queued` : ""}
              {trip.emailCounts.failed ? ` · ${trip.emailCounts.failed} failed (riders can still reply in the app)` : ""}
            </Muted>
          ) : null}
        </View>
      ) : null}
      {trip.notes ? <Muted>{trip.notes}</Muted> : null}
      {canModify ? (
        <View style={{ flexDirection: "row", gap: SPACING.sm }}>
          <Button variant="secondary" label="Edit riders" style={{ flex: 1 }} icon={<UserCheck size={16} color={colors.foreground} />} onPress={onEdit} />
          <Button variant="danger" label="Cancel" loading={cancelling} icon={<Trash2 size={16} color={colors.danger} />} onPress={onCancel} />
        </View>
      ) : null}
    </Card>
  );
}

/** Value that updates `ms` after the last change (live preview without a request per keystroke). */
function useDebounced<T>(value: T, ms = 400): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function ScheduleSheet({ data, onClose, onDone }: { data: Workspace; onClose: () => void; onDone: (t: string) => void }) {
  const { colors } = useTheme();
  const create = useCreateTrip();
  const today = todayIst();
  const riders = useRiders(data);
  const [title, setTitle] = useState("");
  const [tripDate, setTripDate] = useState(today);
  const [departureTime, setDepartureTime] = useState("09:30");
  const [originId, setOriginId] = useState(data.campuses[0]?.id ?? "");
  const [destId, setDestId] = useState(data.campuses.find((c) => c.id !== data.campuses[0]?.id)?.id ?? "");
  const [addReturn, setAddReturn] = useState(false);
  const [returnDate, setReturnDate] = useState(today);
  const [returnTime, setReturnTime] = useState("15:30");
  const [overrideMode, setOverrideMode] = useState<"SMART" | "FULL_DAY">("SMART");
  const [keepBus, setKeepBus] = useState(true);
  const [keepTouched, setKeepTouched] = useState(false);
  const [rsvp, setRsvp] = useState(true);
  const [notes, setNotes] = useState("");
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [teacherIds, setTeacherIds] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const campusName = useMemo(() => new Map(data.campuses.map((c) => [c.id, c.name])), [data.campuses]);
  const total = studentIds.length + teacherIds.length;
  const span = addReturn && isDay(returnDate) && isDay(tripDate) && returnDate >= tripDate ? diffDays(tripDate, returnDate) : 0;
  const maxReturn = isDay(tripDate) ? addDaysToDate(tripDate, MAX_INTER_CAMPUS_SPAN_DAYS) : undefined;

  const datesOk = isDay(tripDate) && tripDate >= today && isHm(departureTime) && (!addReturn || (isDay(returnDate) && returnDate >= tripDate && (!maxReturn || returnDate <= maxReturn) && isHm(returnTime)));
  const previewBody: PreviewInput | null =
    total > 0 && originId && destId && originId !== destId && datesOk
      ? {
          tripDate,
          departureTime,
          originCampusId: originId,
          destinationCampusId: destId,
          riderCount: total,
          studentIds,
          teacherIds,
          addReturnTrip: addReturn,
          returnDate: addReturn ? returnDate : null,
          returnDepartureTime: addReturn ? returnTime : null,
          overrideMode,
          keepBusBetweenDays: addReturn ? keepBus : true,
          rsvpRequired: rsvp,
        }
      : null;
  const debounced = useDebounced(previewBody, 450);
  const preview = useTripPreview(data.ready ? debounced : null);

  const changeTripDate = (d: string) => {
    setTripDate(d);
    if (!isDay(d)) return;
    if (returnDate < d) {
      setReturnDate(d);
      if (!keepTouched) setKeepBus(defaultKeepBusBetweenDays(d, d));
    } else if (!keepTouched) setKeepBus(defaultKeepBusBetweenDays(d, returnDate));
  };
  const changeReturnDate = (d: string) => {
    setReturnDate(d);
    if (isDay(d) && isDay(tripDate) && !keepTouched) setKeepBus(defaultKeepBusBetweenDays(tripDate, d));
  };
  const changeOrigin = (id: string) => {
    setOriginId(id);
    if (id === destId) setDestId(data.campuses.find((c) => c.id !== id)?.id ?? "");
  };

  const submit = () => {
    setError(null);
    if (title.trim().length < 2) return setError("Enter a title for this inter-campus trip.");
    if (!originId || !destId || originId === destId) return setError("Select two different campuses.");
    if (!datesOk) return setError("Check the dates and times. The trip date cannot be in the past and the return must be within 30 days.");
    if (total < 1) return setError("Assign at least one student or teacher.");
    if (preview.data?.error) return setError(preview.data.error);
    create.mutate(
      { ...previewBody!, title: title.trim(), notes: notes.trim() || null },
      {
        onSuccess: (res) => {
          const c = res.created;
          const nums = c?.busNumbers?.length ? c.busNumbers : c?.busNumber != null ? [c.busNumber] : [];
          const busText = nums.length > 1 ? `${nums.length} buses (Buses ${nums.join(", ")})` : `Bus ${nums[0] ?? "assigned"}`;
          const ret = c?.returnBusNumbers ?? [];
          const retNote = ret.length && ret.join(",") !== nums.join(",") ? ` / Return on ${ret.length > 1 ? `Buses ${ret.join(", ")}` : `Bus ${ret[0]}`}` : "";
          const paused = (c?.overrides?.studentsCancelled ?? 0) + (c?.overrides?.teachersCancelled ?? 0);
          onDone(
            c?.rsvpRequired
              ? `Invitations sent. ${c?.emailsQueued ?? 0} email(s) queued; replies lock 30 min before departure. ${busText} will right-size at the cutoff.`
              : `Allocated ${busText}${retNote}.${paused > 0 ? ` Paused ${paused} regular daily ride(s).` : ""} Riders and crew notified.`
          );
        },
        onError: (e) => setError(errorText(e, "Could not schedule trip.")),
      }
    );
  };

  // The picker opens on top of this sheet (nested modals present reliably on iOS).
  const sub = picking ? (
      <RiderPicker
        title="Assign students and teachers"
        riders={riders}
        originId={originId}
        originName={campusName.get(originId)}
        studentIds={studentIds}
        teacherIds={teacherIds}
        onChange={(s, t) => {
          setStudentIds(s);
          setTeacherIds(t);
        }}
        onClose={() => setPicking(false)}
      />
  ) : null;

  const campusOptions = data.campuses.map((c) => ({ value: c.id, label: c.name }));

  return (
    <Sheet
      open
      onClose={onClose}
      title="Schedule inter-campus trip"
      subtitle="Route, idle bus and crew are assigned automatically."
      footer={
        <>
          <Button variant="secondary" label="Cancel" style={{ flex: 1 }} onPress={onClose} />
          <Button
            label="Schedule & allocate"
            style={{ flex: 1 }}
            loading={create.isPending}
            disabled={!title.trim() || total < 1 || !originId || !destId || originId === destId || Boolean(preview.data?.error)}
            icon={<Sparkles size={16} color={colors.primaryForeground} />}
            onPress={submit}
          />
        </>
      }
    >
      <Field label="Trip title">
        <Input value={title} onChangeText={setTitle} maxLength={120} placeholder="Inter-campus science seminar" accessibilityLabel="Trip title" />
      </Field>
      <Field label="Origin campus">
        <SelectField accessibilityLabel="Origin campus" value={originId} options={campusOptions} onChange={changeOrigin} />
      </Field>
      <Field label="Destination campus">
        <SelectField accessibilityLabel="Destination campus" value={destId} options={campusOptions.filter((o) => o.value !== originId)} onChange={setDestId} />
      </Field>
      <DayField label="Trip date" value={tripDate} onChange={changeTripDate} min={today} />
      <TimeField label="Departure time" value={departureTime} onChange={setDepartureTime} />

      <ToggleRow
        label="Also schedule return trip"
        description={`Back to ${campusName.get(originId) || "the origin campus"}, the same day or later.`}
        value={addReturn}
        onChange={(v) => {
          setAddReturn(v);
          if (v) {
            const next = returnDate >= tripDate ? returnDate : tripDate;
            setReturnDate(next);
            if (!keepTouched && isDay(tripDate)) setKeepBus(defaultKeepBusBetweenDays(tripDate, next));
          }
        }}
      />
      {addReturn ? (
        <Card>
          <DayField label="Return trip date" value={returnDate} onChange={changeReturnDate} min={isDay(tripDate) ? tripDate : today} max={maxReturn} />
          <TimeField label="Return departure time" value={returnTime} onChange={setReturnTime} />
          <Badge tone={span === 0 ? "neutral" : "blue"}>{span === 0 ? "Same day return" : span === 1 ? "Overnight (1 day away)" : `${span} days away`}</Badge>
          <Muted>Up to {MAX_INTER_CAMPUS_SPAN_DAYS} days between legs.</Muted>
          {span > 0 ? (
            <ToggleRow
              label="Keep same bus and crew until return"
              description={
                keepBus
                  ? `Bus and crew stay reserved through ${formatDay(returnDate)}, off daily campus routes.`
                  : "A separate free bus and crew do the return, so the daily fleet stays available."
              }
              value={keepBus}
              onChange={(v) => {
                setKeepTouched(true);
                setKeepBus(v);
              }}
            />
          ) : null}
        </Card>
      ) : null}

      <Field label="Regular daily trip override">
        <Segmented value={overrideMode} onChange={setOverrideMode} options={[{ value: "SMART", label: "Smart" }, { value: "FULL_DAY", label: "Full day" }]} />
      </Field>
      <Muted>
        {overrideMode === "SMART"
          ? "Keeps non-conflicting morning pickup (departure day) and afternoon drop (return day); pauses conflicting and away days."
          : "Pauses both morning and evening regular daily buses on every covered date."}
      </Muted>

      <ToggleRow
        label="Ask riders to accept or decline (email + app)"
        description={
          rsvp
            ? "Regular daily buses stay until each rider accepts. Replies lock 30 min before departure; the bus right-sizes, or the trip cancels if nobody accepts."
            : "Mandatory trip: regular daily rides are overridden at once, with no RSVP cutoff."
        }
        value={rsvp}
        onChange={setRsvp}
      />

      <Card>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Riders ({total} selected)</Text>
        <Muted>
          {studentIds.length} student(s) · {teacherIds.length} teacher(s)
        </Muted>
        <SelectedRiders riders={riders} studentIds={studentIds} teacherIds={teacherIds} onRemove={(r) => (r.kind === "STUDENT" ? setStudentIds(studentIds.filter((x) => x !== r.id)) : setTeacherIds(teacherIds.filter((x) => x !== r.id)))} />
        <Button variant="secondary" label={total ? "Change riders" : "Choose riders"} icon={<UserCheck size={16} color={colors.foreground} />} onPress={() => setPicking(true)} />
      </Card>

      <PreviewCard total={total} loading={preview.isFetching} preview={preview.data} error={preview.error ? errorText(preview.error) : null} />

      <Field label="Notes (optional)">
        <Input value={notes} onChangeText={setNotes} maxLength={300} multiline style={{ minHeight: 64, textAlignVertical: "top" }} placeholder="Gate instructions or coordinator contact" accessibilityLabel="Notes" />
      </Field>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {sub}
    </Sheet>
  );
}

function SelectedRiders({ riders, studentIds, teacherIds, onRemove }: { riders: Rider[]; studentIds: string[]; teacherIds: string[]; onRemove: (r: Rider) => void }) {
  const { colors } = useTheme();
  const chosen = riders.filter((r) => (r.kind === "STUDENT" ? studentIds.includes(r.id) : teacherIds.includes(r.id)));
  if (!chosen.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {chosen.slice(0, 30).map((r) => (
        <Button
          key={`${r.kind}-${r.id}`}
          variant="secondary"
          accessibilityLabel={`Remove ${r.fullName}`}
          icon={<X size={14} color={colors.mutedForeground} />}
          onPress={() => onRemove(r)}
          style={{ paddingHorizontal: 10 }}
        >
          <Text style={[TYPE.label, { color: colors.foreground }]}>{r.kind === "TEACHER" ? `${r.fullName} (Teacher)` : r.fullName}</Text>
        </Button>
      ))}
      {chosen.length > 30 ? <Muted>+{chosen.length - 30} more</Muted> : null}
    </View>
  );
}

function PreviewCard({ total, loading, preview, error }: { total: number; loading: boolean; preview: AllocationPreview | undefined; error: string | null }) {
  const { colors } = useTheme();
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Sparkles size={16} color={colors.primary} />
        <Text style={[TYPE.bodyStrong, { color: colors.primary, flex: 1 }]}>Automatic route and bus allocation</Text>
        {loading ? <Muted>Checking fleet…</Muted> : null}
      </View>
      {total < 1 ? (
        <Muted>Choose students and teachers. The app works out how many buses are needed and which free buses to use.</Muted>
      ) : error ? (
        <Alert tone="danger">{error}</Alert>
      ) : preview?.error ? (
        <Alert tone="danger">{preview.error}</Alert>
      ) : preview && preview.convoy.length > 0 ? (
        <>
          <Badge tone={preview.requiredBusCount > 1 ? "amber" : "green"}>
            {`Needs ${preview.requiredBusCount} bus${preview.requiredBusCount === 1 ? "" : "es"} · ${preview.freeBusCount} of ${preview.totalCampusActiveBuses} active free`}
          </Badge>
          <InfoLine label="Route" value={preview.route.name} />
          <Muted>
            {preview.route.distanceKm != null ? `${preview.route.distanceKm} km · ` : ""}~{preview.route.durationMins ?? "?"} min
            {preview.route.mode === "AUTO_CREATE" ? " · direct route created automatically" : preview.route.mode === "REVERSED" ? " · reverse corridor" : ""} · {preview.totalFreeCapacity} free seats at origin
          </Muted>
          {preview.convoy.map((b) => (
            <View key={`o-${b.busId}`} style={{ padding: SPACING.md, borderRadius: RADII.control, backgroundColor: colors.subtle, gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Bus size={14} color={colors.primary} />
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
                    {preview.convoy.length > 1 ? `Bus ${b.convoyIndex}: ` : ""}Bus {b.busNumber}
                  </Text>
                </View>
                <Badge tone="blue">{`${b.assignedTotal}/${b.capacity} seats`}</Badge>
              </View>
              <Muted>
                {b.assignedTeacherCount} teacher(s) · {b.assignedStudentCount} student(s) · {b.unusedSeats ?? Math.max(0, b.capacity - b.assignedTotal)} spare
              </Muted>
              <Muted>
                {b.driverName || "No free driver"}
                {b.conductorName ? ` · ${b.conductorName}` : ""}
              </Muted>
            </View>
          ))}
          <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
            <Clock size={14} color={colors.mutedForeground} style={{ marginTop: 2 }} />
            <Muted style={{ flex: 1 }}>
              Outbound ({formatDay(preview.outboundWindow.tripDate)}): {t12(preview.outboundWindow.departureTime)} → {t12(preview.outboundWindow.arrivalTime)}
              {preview.returnWindow ? ` · Return (${formatDay(preview.returnWindow.tripDate)}): ${t12(preview.returnWindow.departureTime)} → ${t12(preview.returnWindow.arrivalTime)}` : ""}
            </Muted>
          </View>
          {preview.returnConvoy.length > 0 && !preview.keepBusBetweenDays ? (
            <View style={{ gap: 4 }}>
              <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Separate return allocation</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {preview.returnConvoy.map((b) => (
                  <Badge key={`r-${b.busId}`}>{`Bus ${b.busNumber} (${b.assignedTotal}/${b.capacity})${b.driverName ? ` · ${b.driverName}` : ""}`}</Badge>
                ))}
              </View>
            </View>
          ) : null}
          {preview.overrideSummary ? (
            <Muted>
              Daily override: {preview.overridePlan.length} day(s) covered
              {preview.overrideSummary.regularRidesToPause > 0 ? ` · will pause ${preview.overrideSummary.regularRidesToPause} scheduled regular ride(s)` : " · future regular rides on these dates are paused automatically"}
              {preview.overrideSummary.walletHoldReleasePaise > 0 ? ` (releases ₹${(preview.overrideSummary.walletHoldReleasePaise / 100).toFixed(0)} in wallet holds)` : ""}.
              {preview.overrideSummary.alreadyBoardedCount > 0 ? ` ${preview.overrideSummary.alreadyBoardedCount} rider(s) already boarded a regular bus today (kept).` : ""}
            </Muted>
          ) : null}
          {preview.warnings.length ? <Alert tone="warning">{preview.warnings.join(" ")}</Alert> : null}
        </>
      ) : (
        <Muted>{loading ? "Calculating the best buses and crew…" : "Check the dates, times and campuses to see the allocation."}</Muted>
      )}
    </Card>
  );
}

function RiderPicker({
  title,
  riders,
  originId,
  originName,
  studentIds,
  teacherIds,
  onChange,
  onClose,
  capacity,
}: {
  title: string;
  riders: Rider[];
  originId?: string;
  originName?: string;
  studentIds: string[];
  teacherIds: string[];
  onChange: (s: string[], t: string[]) => void;
  onClose: () => void;
  capacity?: number | null;
}) {
  const [q, setQ] = useState("");
  const [role, setRole] = useState<RoleFilter>("ALL");
  const [originOnly, setOriginOnly] = useState(Boolean(originId));
  const total = studentIds.length + teacherIds.length;
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return riders.filter((r) => {
      if (role !== "ALL" && r.kind !== role) return false;
      if (originOnly && originId && r.campusId && r.campusId !== originId) return false;
      return !s || r.fullName.toLowerCase().includes(s) || r.subtitle.toLowerCase().includes(s);
    });
  }, [riders, q, role, originOnly, originId]);
  const toggle = (r: Rider) => {
    if (r.kind === "STUDENT") onChange(studentIds.includes(r.id) ? studentIds.filter((x) => x !== r.id) : [...studentIds, r.id], teacherIds);
    else onChange(studentIds, teacherIds.includes(r.id) ? teacherIds.filter((x) => x !== r.id) : [...teacherIds, r.id]);
  };
  return (
    <Sheet open onClose={onClose} title={title} subtitle={`${total} selected${capacity ? ` · bus fits ${capacity}` : ""}`} footer={<Button label="Done" style={{ flex: 1 }} onPress={onClose} />}>
      {capacity && total > capacity ? <Alert tone="danger">{`The bus fits ${capacity} riders; remove ${total - capacity} before saving.`}</Alert> : null}
      <Segmented value={role} onChange={setRole} options={[{ value: "ALL", label: "All" }, { value: "STUDENT", label: "Students" }, { value: "TEACHER", label: "Teachers" }]} />
      {originId ? <ToggleRow label={`${originName || "Origin campus"} only`} description="Show only people from the origin campus." value={originOnly} onChange={setOriginOnly} /> : null}
      <SearchInput value={q} onChangeText={setQ} placeholder="Search by name, ID or department" />
      {list.slice(0, 60).map((r) => {
        const checked = r.kind === "STUDENT" ? studentIds.includes(r.id) : teacherIds.includes(r.id);
        return (
          <CheckRow
            key={`${r.kind}-${r.id}`}
            checked={checked}
            onPress={() => toggle(r)}
            title={r.fullName}
            subtitle={r.subtitle}
            right={<Badge tone={r.kind === "TEACHER" ? "blue" : "neutral"}>{r.kind === "TEACHER" ? "Teacher" : "Student"}</Badge>}
          />
        );
      })}
      {list.length === 0 ? <Muted>No students or teachers match that filter.</Muted> : null}
      {list.length > 60 ? <Muted>Showing the first 60 matches. Search to narrow the list.</Muted> : null}
    </Sheet>
  );
}

function EditRidersSheet({ data, trip, onClose, onDone }: { data: Workspace; trip: InterCampusTrip; onClose: () => void; onDone: (t: string) => void }) {
  const { colors } = useTheme();
  const update = useUpdateTripRiders();
  const riders = useRiders(data);
  const [studentIds, setStudentIds] = useState(trip.studentIds);
  const [teacherIds, setTeacherIds] = useState(trip.teacherIds);
  const [applyPaired, setApplyPaired] = useState(trip.tripLeg !== "SINGLE");
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = studentIds.length + teacherIds.length;

  const save = () => {
    setError(null);
    if (total < 1) return setError("At least one student or teacher must remain on this trip.");
    if (trip.busCapacity && total > trip.busCapacity) return setError(`Bus ${trip.busNumber} fits ${trip.busCapacity} riders; remove ${total - trip.busCapacity} before saving.`);
    update.mutate(
      { id: trip.id, studentIds, teacherIds, applyToPairedLeg: trip.tripLeg !== "SINGLE" ? applyPaired : true },
      {
        onSuccess: (res) => {
          const emails = res.emailsQueued ? ` ${res.emailsQueued} email(s) queued (+${res.addedCount ?? 0} invited, −${res.removedCount ?? 0} removed).` : "";
          onDone(`Assigned students and teachers updated.${emails}`);
        },
        onError: (e) => setError(errorText(e, "Could not update riders.")),
      }
    );
  };

  // The picker opens on top of this sheet (nested modals present reliably on iOS).
  const sub = picking ? (
      <RiderPicker
        title={`Riders · ${trip.title}`}
        riders={riders}
        studentIds={studentIds}
        teacherIds={teacherIds}
        capacity={trip.busCapacity}
        onChange={(s, t) => {
          setStudentIds(s);
          setTeacherIds(t);
        }}
        onClose={() => setPicking(false)}
      />
  ) : null;

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Riders · ${trip.title}`}
      subtitle={`Bus ${trip.busNumber ?? "unassigned"} · ${trip.busCapacity ? `${trip.busCapacity} seats` : "capacity not set"}`}
      footer={
        <>
          <Button variant="secondary" label="Cancel" style={{ flex: 1 }} onPress={onClose} />
          <Button label="Save riders" style={{ flex: 1 }} loading={update.isPending} onPress={save} />
        </>
      }
    >
      <Badge tone={trip.busCapacity && total > trip.busCapacity ? "red" : "blue"}>{`${total} selected`}</Badge>
      {trip.tripLeg !== "SINGLE" ? (
        <ToggleRow
          label={`Sync with the ${trip.tripLeg === "OUTBOUND" ? "return" : "outbound"} leg`}
          description="Updates both legs and restores eligible regular daily rides for removed riders."
          value={applyPaired}
          onChange={setApplyPaired}
        />
      ) : null}
      <SelectedRiders riders={riders} studentIds={studentIds} teacherIds={teacherIds} onRemove={(r) => (r.kind === "STUDENT" ? setStudentIds(studentIds.filter((x) => x !== r.id)) : setTeacherIds(teacherIds.filter((x) => x !== r.id)))} />
      <Button variant="secondary" label="Add or remove riders" icon={<UserCheck size={16} color={colors.foreground} />} onPress={() => setPicking(true)} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {sub}
    </Sheet>
  );
}
