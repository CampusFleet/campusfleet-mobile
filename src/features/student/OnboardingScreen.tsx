/**
 * Onboarding, details only (web /portal/onboarding): 1. details and class → 2. home and pickup stop →
 * 3. live pass photo and Face ID. Face ID blocks saving only when GET /api/students/boarding-options says
 *    `faceIdRequiredAtOnboarding` (Face ID on every bus). During a pilot (some buses) it is optional; while the
 *    request loads or when it fails, it stays required (`faceIdRequiredFrom`).
 * "Save and continue" goes to Plan, where the student picks the semester pass or pay per trip. No payment here.
 *
 * - Everything shown comes from the server: campuses, classes, stops/zone/fee. No placeholder values.
 * - POST /api/students/onboarding saves the profile (creating the students row) before the camera opens,
 *   because the portrait and Face ID routes need that row.
 * - A draft (no photo) is kept on the phone so a closed app does not lose the form.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import Storage from "expo-sqlite/kv-store";
import { Camera, Check, ChevronDown, ChevronUp, ScanFace, UserRound } from "lucide-react-native";
import { useQueryClient } from "@tanstack/react-query";
import { api, isApiError } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Screen, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { usePortalHref } from "@/navigation/hrefs";
import { useBoardingPolicy } from "@/features/shared/api";
import { faceIdIsPilot } from "@/lib/boarding-locks";
import { Avatar, CardHeader, PickerField } from "@/features/shared/ui";
import { studentKeys, useAcademic, useBoardingOptions, useCampuses, useConsent, usePickupOptions, usePlan, useStudentMe } from "./api";
import { BOARDING_COPY, faceIdRequiredFrom } from "./boarding";
import { CONSENT_POINTS, CONSENT_SUMMARY } from "./consent";
import { FACE_PRIVACY_URL, TERMS_URL, useCurrentTermsVersion } from "@/features/shared/terms";
import { AcademicFields, type AcademicValue } from "./components/AcademicFields";
import { FaceCapture, type CaptureMode } from "./components/FaceCapture";
import { HomePickup, type HomeValue } from "./components/HomePickup";
import { EMPTY_FORM, emailStudentId, formProblems, phoneError, realPhone, realText, semesterOf, type OnboardingForm } from "./onboardingForm";

const draftKey = (userId: string) => `cf-onboarding-draft-v1-${userId}`;
const isStoredPortrait = (url?: string | null) => Boolean(url && url.startsWith("/api/biometrics/portrait/"));

export function OnboardingScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const to = usePortalHref();
  const plan = usePlan();
  const me = useStudentMe();
  const campuses = useCampuses();
  const academic = useAcademic();
  const loaded = campuses.data && academic.data && (me.isSuccess || me.isError);
  const failed = campuses.isError || academic.isError;
  if (failed && !loaded) {
    return (
      <Screen onRefresh={() => Promise.all([campuses.refetch(), academic.refetch(), me.refetch()])}>
        <Alert tone="danger" title="Could not load the form">
          {(campuses.error || academic.error)?.message ?? "Check your connection and try again."}
        </Alert>
        <Button variant="secondary" label="Try again" onPress={() => void Promise.all([campuses.refetch(), academic.refetch(), me.refetch()])} />
      </Screen>
    );
  }
  if (plan.data?.hasAccess) {
    // Same rule as the web: a student who can ride changes details in Account, not here.
    return (
      <Screen>
        <Card>
          <EmptyState
            icon={<Check size={24} color={colors.success} />}
            title="Your details are done"
            description="You can ride. Change your profile or pickup stop in Account."
            action={
              <View style={{ gap: SPACING.sm }}>
                <Button label="Go to My Commute" onPress={() => router.replace(to(""))} />
                <Button variant="secondary" label="Open Account" onPress={() => router.navigate(to("settings"))} />
              </View>
            }
          />
        </Card>
      </Screen>
    );
  }
  if (!loaded || !user) {
    return (
      <Screen>
        <Skeleton lines={3} height={160} />
      </Screen>
    );
  }
  return <OnboardingForm userId={user.id} email={user.email} sessionName={user.fullName} />;
}

function OnboardingForm({ userId, email, sessionName }: { userId: string; email: string; sessionName: string }) {
  const { colors } = useTheme();
  const to = usePortalHref();
  const qc = useQueryClient();
  const me = useStudentMe();
  const campuses = useCampuses().data!;
  const academic = useAcademic().data!;
  const options = useBoardingOptions();
  const policy = useBoardingPolicy();
  const consentStatus = useConsent();
  const faceIdRequired = faceIdRequiredFrom(options);
  const faceIdPilot = !faceIdRequired && Boolean(policy.data && faceIdIsPilot(policy.data));

  const [form, setForm] = useState<OnboardingForm>(EMPTY_FORM);
  const [ready, setReady] = useState(false);
  const set = useCallback((patch: Partial<OnboardingForm>) => setForm((f) => ({ ...f, ...patch })), []);
  const setAcademic = useCallback((patch: Partial<AcademicValue>) => setForm((f) => ({ ...f, ...patch })), []);
  const userPickedStop = useRef(false);
  const [photo, setPhoto] = useState<{ url: string; preview: string } | null>(null);
  const [faceIdDone, setFaceIdDone] = useState(false);
  const [extraLook, setExtraLook] = useState(false);
  const [consent, setConsent] = useState(false);
  // Nothing is saved (so no student account exists) until the Terms are accepted.
  const [termsAccepted, setTermsAccepted] = useState(false);
  const termsVersion = useCurrentTermsVersion();
  const [showConsent, setShowConsent] = useState(false);
  const [capture, setCapture] = useState<{ mode: CaptureMode; append: boolean } | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<"photo" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  // Face ID already set up: show "Set up", not a fresh setup that would replace the templates.
  useEffect(() => {
    if (consentStatus.data?.enrolled && !consentStatus.data.needsReconsent) {
      setFaceIdDone(true);
      setConsent(true);
    }
  }, [consentStatus.data]);

  // Saved profile first, then the phone draft, then values we can derive (never invented).
  useEffect(() => {
    let alive = true;
    (async () => {
      const raw = await Storage.getItem(draftKey(userId)).catch(() => null);
      let draft: Partial<OnboardingForm> = {};
      try {
        draft = raw ? (JSON.parse(raw) as Partial<OnboardingForm>) : {};
      } catch {
        draft = {};
      }
      if (!alive) return;
      const s = me.data;
      const classId = s?.classId || draft.classId || "";
      const cls = academic.classes.find((c) => c.id === classId);
      const lat = s?.homeLatitude ?? draft.home?.latitude;
      const lng = s?.homeLongitude ?? draft.home?.longitude;
      const address = realText(s?.homeAddress) || realText(draft.home?.address);
      const only = campuses.length === 1 ? campuses[0] : undefined;
      setForm({
        fullName: realText(s?.fullName) || realText(draft.fullName) || realText(sessionName),
        phone: realPhone(s?.phone) || realPhone(draft.phone),
        studentIdCode: realText(s?.studentIdCode) || realText(draft.studentIdCode) || emailStudentId(email),
        campusId: s?.campusId || draft.campusId || cls?.campus_id || only?.id || "",
        courseId: cls?.course_id || draft.courseId || "",
        branchId: cls?.branch_id || draft.branchId || "",
        specializationId: cls?.specialization_id || draft.specializationId || "",
        semester: cls ? String(semesterOf(cls) ?? "") : draft.semester || "",
        classId: cls ? cls.id : "",
        emergencyName: realText(s?.emergencyContact.name) || realText(draft.emergencyName),
        emergencyPhone: realPhone(s?.emergencyContact.phone) || realPhone(draft.emergencyPhone),
        home: lat != null && lng != null && Number.isFinite(Number(lat)) ? { latitude: Number(lat), longitude: Number(lng), address } : null,
        stopId: s?.primaryStopId || draft.stopId || "",
      });
      if (s?.primaryStopId || draft.stopId) userPickedStop.current = true;
      if (isStoredPortrait(s?.photoUrl)) setPhoto({ url: s!.photoUrl!, preview: s!.photoUrl! });
      setReady(true);
    })();
    return () => {
      alive = false;
    };
    // Initialise once from the loaded data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => void Storage.setItem(draftKey(userId), JSON.stringify(form)).catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [form, ready, userId]);

  const pickup = usePickupOptions(form.home ? { latitude: form.home.latitude, longitude: form.home.longitude } : null, form.campusId || null);
  useEffect(() => {
    const d = pickup.data;
    if (!d) return;
    setForm((f) => {
      const keep = userPickedStop.current && d.options.some((o) => o.stopId === f.stopId && o.routeId);
      return keep ? f : { ...f, stopId: d.defaultStopId || "" };
    });
  }, [pickup.data]);

  const onHome = useCallback((h: HomeValue) => {
    userPickedStop.current = false;
    setForm((f) => ({ ...f, home: h }));
  }, []);
  const onStop = useCallback((id: string) => {
    userPickedStop.current = true;
    setForm((f) => ({ ...f, stopId: id }));
  }, []);

  const problems = formProblems(form);
  const formComplete = problems.details.length === 0 && problems.home.length === 0;
  const formKey = useMemo(() => JSON.stringify(form), [form]);
  const campus = campuses.find((c) => c.id === form.campusId) || null;
  const faceIdMissing = faceIdRequired && !faceIdDone;

  const save = async (): Promise<boolean> => {
    setError(null);
    if (!termsAccepted) {
      setError(TERMS_MISSING);
      return false;
    }
    if (!termsVersion.data) {
      setError("Could not load the Terms and Conditions. Check your connection and try again.");
      void termsVersion.refetch();
      return false;
    }
    if (!formComplete) {
      setShowErrors(true);
      setError(`Still needed: ${[...problems.details, ...problems.home].join(", ")}.`);
      return false;
    }
    if (savedKey === formKey) return true;
    try {
      await api.post("/api/students/onboarding", {
        fullName: form.fullName,
        phone: form.phone,
        studentIdCode: form.studentIdCode,
        campusId: form.campusId,
        classId: form.classId,
        emergencyName: form.emergencyName,
        emergencyPhone: form.emergencyPhone,
        home: form.home,
        stopId: form.stopId,
        acceptTerms: true,
        termsVersion: termsVersion.data,
      });
      setSavedKey(formKey);
      void qc.invalidateQueries({ queryKey: studentKeys.me });
      void qc.invalidateQueries({ queryKey: studentKeys.plan });
      return true;
    } catch (e) {
      setShowErrors(true);
      setError(e instanceof Error ? e.message : "Could not save your details. Please try again.");
      // 409 from a Terms change: load the new version and ask again.
      if (isApiError(e) && e.status === 409 && /Terms/.test(e.message)) {
        setTermsAccepted(false);
        void termsVersion.refetch();
      }
      return false;
    }
  };

  const openCamera = async (mode: CaptureMode, append = false) => {
    setBusy("photo");
    try {
      if (await save()) setCapture({ mode, append });
    } finally {
      setBusy(null);
    }
  };

  const blockedReason = !formComplete
    ? `Still needed: ${[...problems.details, ...problems.home].join(", ")}.`
    : !photo
      ? "Take your pass photo first."
      : faceIdMissing
        ? "Set up Face ID first (step 2). The bus cameras use it to check you in."
        : !termsAccepted
          ? TERMS_MISSING
          : null;

  const saveAndContinue = async () => {
    if (blockedReason) {
      setShowErrors(true);
      setError(blockedReason);
      return;
    }
    setBusy("save");
    try {
      if (!(await save())) return;
      await Storage.removeItem(draftKey(userId)).catch(() => {});
      await qc.invalidateQueries({ queryKey: studentKeys.plan });
      router.replace(to("plan"));
    } finally {
      setBusy(null);
    }
  };

  if (!ready) {
    return (
      <Screen>
        <Skeleton lines={3} height={160} />
      </Screen>
    );
  }

  const err = (bad: boolean) => (showErrors && bad ? "Required" : null);
  return (
    <>
      <Screen onRefresh={() => Promise.all([me.refetch(), pickup.refetch(), policy.refetch()])}>
        {me.data?.photoLocked && photo ? (
          <Alert tone="info">Your pass photo is locked once your pass is paid. Ask the transport office to change it.</Alert>
        ) : null}
        <Card>
          <CardHeader icon={<UserRound size={20} color={colors.primary} />} title="1. Your details" subtitle="As on your student ID card" />
          <Field label="Full name" error={err(form.fullName.trim().length < 2)}>
            <Input value={form.fullName} onChangeText={(v) => set({ fullName: v })} autoComplete="name" maxLength={100} />
          </Field>
          <Field label="Phone" error={showErrors ? phoneError(form.phone) : null}>
            <Input value={form.phone} onChangeText={(v) => set({ phone: v })} keyboardType="phone-pad" autoComplete="tel" maxLength={16} />
          </Field>
          <Field label="Student ID" hint="Optional. Filled from your college email when possible.">
            <Input value={form.studentIdCode} onChangeText={(v) => set({ studentIdCode: v.toUpperCase() })} autoCapitalize="characters" maxLength={30} />
          </Field>
          <Field label="Campus" error={err(!form.campusId)}>
            <PickerField
              title="Campus"
              placeholder="Choose campus"
              value={form.campusId}
              onChange={(v) => set({ campusId: v, classId: "" })}
              options={campuses.map((c) => ({ value: c.id, label: c.name || "Unnamed campus" }))}
            />
          </Field>
          <AcademicFields academic={academic} value={form} onChange={setAcademic} showErrors={showErrors} />
          <Field label="Emergency contact name" error={err(form.emergencyName.trim().length < 2)}>
            <Input value={form.emergencyName} onChangeText={(v) => set({ emergencyName: v })} maxLength={100} />
          </Field>
          <Field label="Emergency contact phone" error={showErrors ? phoneError(form.emergencyPhone) : null}>
            <Input value={form.emergencyPhone} onChangeText={(v) => set({ emergencyPhone: v })} keyboardType="phone-pad" maxLength={16} />
          </Field>
        </Card>

        <HomePickup
          title="2. Home and pickup stop"
          home={form.home}
          stopId={form.stopId}
          campus={campus}
          options={pickup.data?.options ?? []}
          loadingOptions={pickup.isFetching}
          outOfServiceArea={Boolean(pickup.data?.outOfServiceArea)}
          onHome={onHome}
          onStop={onStop}
          showErrors={showErrors}
        />

        <Card>
          <CardHeader
            icon={<Camera size={20} color={colors.primary} />}
            title="3. Pass photo"
            subtitle="Taken live with your front camera. Conductors check it when you board."
            action={photo ? <Badge tone="green" dot>Done</Badge> : <Badge tone="amber">Needed</Badge>}
          />
          <View style={styles.photoRow}>
            {photo?.preview.startsWith("data:") ? (
              <Image source={{ uri: photo.preview }} style={styles.photo} accessibilityLabel="Your pass photo" />
            ) : photo ? (
              <Avatar name={form.fullName} photoUrl={photo.url} size={88} />
            ) : (
              <View style={[styles.photo, styles.photoEmpty, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
                <Camera size={26} color={colors.mutedForeground} />
              </View>
            )}
            <View style={[styles.flex, { gap: SPACING.sm }]}>
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                <Text style={{ fontWeight: "700", color: colors.foreground }}>Step 1.</Text> Centre your face and take the photo. You can check it and retake it.
              </Text>
              <Button
                variant={photo ? "secondary" : "primary"}
                label={photo ? "Retake photo" : "Take pass photo"}
                loading={busy === "photo" && capture?.mode !== "faceid"}
                disabled={busy !== null || Boolean(me.data?.photoLocked && photo)}
                onPress={() => void openCamera("photo")}
              />
            </View>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <View style={styles.faceHead}>
            <ScanFace size={18} color={colors.foreground} />
            <Text style={[TYPE.sectionTitle, styles.flex, { color: colors.foreground }]}>Step 2. Face ID for boarding{faceIdRequired ? "" : " (optional)"}</Text>
            {faceIdDone ? <Badge tone="green" dot>Set up</Badge> : faceIdRequired ? <Badge tone="amber">Required</Badge> : null}
          </View>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: consent }}
            onPress={() => setConsent((v) => !v)}
            style={styles.consentRow}
          >
            <View style={[styles.box, { borderColor: consent ? colors.primary : colors.input, backgroundColor: consent ? colors.primary : "transparent" }]}>
              {consent ? <Check size={14} color={colors.primaryForeground} /> : null}
            </View>
            <Text style={[TYPE.body, styles.flex, { color: colors.foreground }]}>{CONSENT_SUMMARY}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showConsent }} onPress={() => setShowConsent((v) => !v)} style={styles.consentToggle}>
            <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>How we use your face data</Text>
            {showConsent ? <ChevronUp size={16} color={colors.mutedForeground} /> : <ChevronDown size={16} color={colors.mutedForeground} />}
          </Pressable>
          {showConsent ? CONSENT_POINTS.map((p) => <Text key={p} style={[TYPE.label, { color: colors.mutedForeground }]}>{`• ${p}`}</Text>) : null}
          <Button
            variant="secondary"
            label={faceIdDone ? "Redo Face ID" : "Set up Face ID"}
            icon={<ScanFace size={16} color={colors.foreground} />}
            disabled={!photo || !consent || busy !== null}
            loading={busy === "photo" && capture?.mode === "faceid"}
            onPress={() => void openCamera("faceid")}
          />
          {!photo ? (
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Take your pass photo first.</Text>
          ) : !consent && !faceIdDone ? (
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Tick the consent box to continue.</Text>
          ) : null}
          {faceIdDone ? (
            <View style={[styles.extra, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
              <Text style={[TYPE.body, { color: colors.foreground }]}>
                <Text style={{ fontWeight: "700" }}>Wear glasses?</Text> Add a second scan with them {extraLook ? "on or off again" : "off (or on, if you scanned without them)"}. The door camera then knows both looks.
              </Text>
              <Button variant="secondary" label={extraLook ? "Add another look" : "Add a second look"} disabled={busy !== null} onPress={() => void openCamera("faceid", true)} />
              {extraLook ? <Badge tone="green" dot>Second look saved</Badge> : null}
            </View>
          ) : null}
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
            {faceIdRequired
              ? "Required: the bus cameras check you in by face. Tick the consent box, then follow the head-turn prompts."
              : "You can skip this. “Mark me on the bus”, the conductor's QR and your bus pass still work."}
          </Text>
          {faceIdPilot ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{BOARDING_COPY.faceIdPilotHint}</Text> : null}
        </Card>

        <View style={{ gap: SPACING.sm }}>
          {error ? (
            <Text style={[TYPE.labelStrong, { color: colors.danger }]} accessibilityRole="alert">
              {error}
            </Text>
          ) : blockedReason ? (
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{blockedReason}</Text>
          ) : null}
          <View style={styles.consentRow}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: termsAccepted }}
              accessibilityLabel="I agree to the Terms and Conditions and the Face ID privacy notice"
              hitSlop={10}
              onPress={() => {
                setTermsAccepted((v) => !v);
                if (error === TERMS_MISSING) setError(null);
              }}
            >
              <View style={[styles.box, { borderColor: termsAccepted ? colors.primary : colors.input, backgroundColor: termsAccepted ? colors.primary : "transparent" }]}>
                {termsAccepted ? <Check size={14} color={colors.primaryForeground} /> : null}
              </View>
            </Pressable>
            <Text style={[TYPE.body, styles.flex, { color: colors.foreground }]}>
              I agree to the{" "}
              <Text accessibilityRole="link" style={[styles.link, { color: colors.primary }]} onPress={() => void WebBrowser.openBrowserAsync(TERMS_URL)}>
                Terms and Conditions
              </Text>{" "}
              and the{" "}
              <Text accessibilityRole="link" style={[styles.link, { color: colors.primary }]} onPress={() => void WebBrowser.openBrowserAsync(FACE_PRIVACY_URL)}>
                Face ID privacy notice
              </Text>
              {faceIdRequired
                ? ", including that Face ID is required and is deleted only when I delete my account."
                : ", including that my Face ID, if I set it up, is deleted only when I delete my account."}
            </Text>
          </View>
          <Button size="lg" label="Save and continue" loading={busy === "save"} disabled={busy !== null} onPress={() => void saveAndContinue()} style={blockedReason ? { opacity: 0.7 } : undefined} />
        </View>
      </Screen>
      <FaceCapture
        open={capture !== null}
        mode={capture?.mode ?? "photo"}
        append={capture?.append}
        onClose={() => setCapture(null)}
        onDone={({ photoUrl, preview, faceId }) => {
          if (photoUrl) {
            setPhoto({ url: photoUrl, preview: preview || photoUrl });
            void qc.invalidateQueries({ queryKey: studentKeys.me });
          }
          if (faceId) {
            if (capture?.append) setExtraLook(true);
            setFaceIdDone(true);
            void qc.invalidateQueries({ queryKey: studentKeys.consent });
          }
          setError(null);
        }}
      />
    </>
  );
}

const TERMS_MISSING = "Accept the Terms and Conditions first (tick the box above Save and continue).";
const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  link: { fontWeight: "700", textDecorationLine: "underline" },
  photoRow: { flexDirection: "row", alignItems: "flex-start", gap: SPACING.lg },
  photo: { width: 88, height: 88, borderRadius: 24 },
  photoEmpty: { borderWidth: 1, alignItems: "center", justifyContent: "center" },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: SPACING.xs },
  faceHead: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  consentRow: { flexDirection: "row", gap: SPACING.md, alignItems: "flex-start", minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center", marginTop: 1 },
  consentToggle: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  extra: { gap: SPACING.sm, padding: SPACING.md, borderRadius: RADII.control, borderWidth: 1 },
});
