import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { usePortalHref } from "@/navigation/hrefs";
import { Camera, CheckCircle2, LocateFixed, MapPin, ShieldCheck } from "lucide-react-native";
import { TransitMap, type TransitMapStop } from "@/components/TransitMap";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, SectionTitle } from "@/components/ui";
import { RADII, TYPE } from "@/constants/theme";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

const CONSENT_VERSION = "FACEID-2026-11-v1";
const CONSENT_SUMMARY =
  "I agree that CampusFleet may create a face template from my live photos and use it only to record boarding/alighting on university buses and detect unauthorised riders. I can withdraw consent and delete my face data at any time.";

interface CampusOption {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

interface ClassOption {
  id: string;
  name: string;
  campus_id?: string | null;
  semester?: number | null;
}

interface PickupOption {
  stopId: string;
  name: string;
  latitude: number;
  longitude: number;
  distanceKm?: number;
  walkMins?: number;
  routeName?: string | null;
  zoneName?: string | null;
  semesterFee?: number | null;
}

interface FaceChallenge {
  token: string;
  turn: "LEFT" | "RIGHT";
  expiresAt: string;
}

export default function OnboardingScreen() {
  const router = useRouter();
  const to = usePortalHref();
  const { user } = useAuth();
  const { colors } = useTheme();
  const { contentMaxWidth } = useResponsiveLayout();
  const cameraRef = useRef<CameraView | null>(null);
  const [camPerm, requestCamPerm] = useCameraPermissions();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [campuses, setCampuses] = useState<CampusOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Step 1: details
  const [fullName, setFullName] = useState(user?.fullName || "");
  const [phone, setPhone] = useState("");
  const [studentIdCode, setStudentIdCode] = useState("");
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [campusId, setCampusId] = useState(user?.campusId || "");
  const [classId, setClassId] = useState("");
  const [classQuery, setClassQuery] = useState("");

  // Step 2: home map pin + pickup stop
  const [home, setHome] = useState<{ latitude: number; longitude: number } | null>(null);
  const [address, setAddress] = useState("");
  const [pickups, setPickups] = useState<PickupOption[]>([]);
  const [stopId, setStopId] = useState("");
  const [loadingStops, setLoadingStops] = useState(false);

  // Step 3: Face ID / live photo
  const [faceRequired, setFaceRequired] = useState(true);
  const [consentChecked, setConsentChecked] = useState(false);
  const [challenge, setChallenge] = useState<FaceChallenge | null>(null);
  const [frames, setFrames] = useState<string[]>([]);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingInit(true);
      try {
        const [onbRes, acadRes, setRes] = await Promise.all([
          apiFetch("/api/students/onboarding"),
          apiFetch("/api/academic/cascade"),
          apiFetch("/api/fleet/settings").catch(() => null),
        ]);
        const oData = await onbRes.json().catch(() => ({}));
        const aData = await acadRes.json().catch(() => ({}));
        if (active && oData?.success && Array.isArray(oData.campuses)) {
          const list = oData.campuses as CampusOption[];
          setCampuses(list);
          if (!campusId && list.length === 1) setCampusId(list[0].id);
        }
        if (active && aData?.success && Array.isArray(aData.classes)) {
          setClasses(aData.classes as ClassOption[]);
        }
        if (active && setRes?.ok) {
          const sData = await setRes.json().catch(() => ({}));
          setFaceRequired(Boolean(sData?.settings?.validationLocks?.faceId));
        }
      } catch (e) {
        if (active) setError((e as Error).message || "Could not load onboarding data.");
      } finally {
        if (active) setLoadingInit(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredClasses = useMemo(() => {
    const q = classQuery.trim().toLowerCase();
    return classes
      .filter((c) => !campusId || !c.campus_id || c.campus_id === campusId)
      .filter((c) => !q || (c.name || "").toLowerCase().includes(q))
      .slice(0, 30);
  }, [classes, campusId, classQuery]);

  const fetchPickupStops = useCallback(
    async (lat: number, lng: number, targetCampusId: string) => {
      setLoadingStops(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          lat: String(lat),
          lng: String(lng),
          ...(targetCampusId ? { campusId: targetCampusId } : {}),
        });
        const res = await apiFetch(`/api/students/pickup-options?${qs.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || "Could not load stops.");
        const opts = Array.isArray(data.options) ? (data.options as PickupOption[]) : [];
        setPickups(opts);
        if (data.defaultStopId && opts.some((o) => o.stopId === data.defaultStopId)) {
          setStopId(String(data.defaultStopId));
        } else if (opts[0]) {
          setStopId(opts[0].stopId);
        }
        if (data.outOfServiceArea) {
          setInfo("This pin looks far from your campus corridor. Check the closest stops below.");
        } else {
          setInfo(null);
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoadingStops(false);
      }
    },
    []
  );

  const pickHomeCoords = (coords: { latitude: number; longitude: number }) => {
    setHome(coords);
    void fetchPickupStops(coords.latitude, coords.longitude, campusId);
  };

  const useMyLocation = async () => {
    setError(null);
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) {
      setError("Allow location permission, or tap directly on the map to place your home pin.");
      return;
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null);
    if (!pos) {
      setError("Could not get GPS fix. Tap on the map to place your home pin.");
      return;
    }
    pickHomeCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
  };

  const goStep2 = () => {
    setError(null);
    if (fullName.trim().length < 2) return setError("Enter your full name.");
    if (!/^\+?[0-9][0-9\s-]{8,14}$/.test(phone.trim())) return setError("Enter a valid phone number.");
    if (!campusId) return setError("Choose your campus.");
    if (!classId) return setError("Choose your class.");
    if (emergencyName.trim().length < 2) return setError("Enter an emergency contact name.");
    if (!/^\+?[0-9][0-9\s-]{8,14}$/.test(emergencyPhone.trim())) return setError("Enter a valid emergency phone number.");
    setStep(2);
    if (!home) {
      const c = campuses.find((x) => x.id === campusId);
      if (c && Number.isFinite(c.latitude) && Number.isFinite(c.longitude)) {
        setHome({ latitude: c.latitude, longitude: c.longitude });
      }
    }
  };

  const saveProfileAndContinue = async () => {
    setError(null);
    if (!home) return setError("Tap the map or use GPS to place your home pin.");
    if (address.trim().length < 3) return setError("Enter your home address or area name.");
    if (!stopId) return setError("Choose a pickup stop.");
    setBusy(true);
    try {
      const res = await apiFetch("/api/students/onboarding", {
        method: "POST",
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          studentIdCode: studentIdCode.trim(),
          campusId,
          classId,
          emergencyName: emergencyName.trim(),
          emergencyPhone: emergencyPhone.trim(),
          home: { latitude: home.latitude, longitude: home.longitude, address: address.trim() },
          stopId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Could not save onboarding details.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setStep(3);
      if (faceRequired) {
        const chRes = await apiFetch("/api/biometrics/challenge");
        const chData = await chRes.json().catch(() => ({}));
        if (chRes.ok && chData.success && chData.token) {
          setChallenge({ token: chData.token, turn: chData.turn === "LEFT" ? "LEFT" : "RIGHT", expiresAt: chData.expiresAt });
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const startNewChallenge = async () => {
    setError(null);
    setFrames([]);
    const chRes = await apiFetch("/api/biometrics/challenge");
    const chData = await chRes.json().catch(() => ({}));
    if (chRes.ok && chData.success && chData.token) {
      setChallenge({ token: chData.token, turn: chData.turn === "LEFT" ? "LEFT" : "RIGHT", expiresAt: chData.expiresAt });
    } else {
      setError(chData.error || "Could not start Face ID scan.");
    }
  };

  const captureFrame = async (portraitOnly = false) => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    setError(null);
    try {
      const pic = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.65,
        skipProcessing: false,
      });
      if (!pic?.base64) throw new Error("Camera did not return an image. Try again.");
      const dataUri = `data:image/jpeg;base64,${pic.base64}`;
      if (portraitOnly) {
        const res = await apiFetch("/api/students/portrait", {
          method: "POST",
          body: JSON.stringify({ portrait: dataUri }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || "Could not save pass photo.");
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setStep(4);
        return;
      }
      const next = [...frames, dataUri];
      setFrames(next);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCapturing(false);
    }
  };

  const submitFaceId = async () => {
    if (!consentChecked) return setError("Tick the consent checkbox to continue.");
    if (!challenge) return setError("Start the scan first.");
    if (frames.length < 3) return setError("Capture all 3 angles first.");
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/biometrics/enroll-v2", {
        method: "POST",
        body: JSON.stringify({
          consentVersion: CONSENT_VERSION,
          consentGiven: true,
          challenge: challenge.token,
          frames,
          portrait: frames[0],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || "Face ID enrollment failed. Please retake.");
      }
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setStep(4);
    } catch (e) {
      setError((e as Error).message);
      setFrames([]);
      void startNewChallenge();
    } finally {
      setBusy(false);
    }
  };

  const mapStops = useMemo<TransitMapStop[]>(
    () =>
      pickups.map((p) => ({
        id: p.stopId,
        name: p.name,
        latitude: p.latitude,
        longitude: p.longitude,
        isMine: p.stopId === stopId,
      })),
    [pickups, stopId]
  );

  const anglePrompt =
    frames.length === 0
      ? "Step 1/3: Look straight at the camera"
      : frames.length === 1
        ? `Step 2/3: Turn your head slowly to your ${challenge?.turn === "LEFT" ? "LEFT" : "RIGHT"}`
        : frames.length === 2
          ? "Step 3/3: Look straight again"
          : "All 3 photos captured — tap Save Face ID";

  if (loadingInit) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        contentMaxWidth ? { maxWidth: contentMaxWidth, width: "100%", alignSelf: "center" } : null,
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.stepBar}>
        <Badge tone="brand">Step {Math.min(step, 3)} of 3</Badge>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
          {step === 1 ? "Details" : step === 2 ? "Home & stop" : step === 3 ? "Photo & Face ID" : "Done"}
        </Text>
      </View>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {info ? <Alert tone="info">{info}</Alert> : null}

      {step === 1 ? (
        <Card>
          <SectionTitle>Your details</SectionTitle>
          <Field label="Full name">
            <Input value={fullName} onChangeText={setFullName} placeholder="Full name" />
          </Field>
          <Field label="Phone number">
            <Input value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" keyboardType="phone-pad" />
          </Field>
          <Field label="Student ID (optional)">
            <Input value={studentIdCode} onChangeText={setStudentIdCode} placeholder="e.g. 220101" autoCapitalize="characters" />
          </Field>

          <Field label="Campus">
            <View style={styles.chips}>
              {campuses.map((c) => {
                const active = c.id === campusId;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => {
                      setCampusId(c.id);
                      setClassId("");
                    }}
                    style={[
                      styles.chip,
                      {
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active ? colors.brandSoft : colors.subtle,
                      },
                    ]}
                  >
                    <Text style={[TYPE.labelStrong, { color: active ? colors.primary : colors.foreground }]}>
                      {c.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Field>

          <Field label="Class">
            <Input value={classQuery} onChangeText={setClassQuery} placeholder="Search your course / semester…" />
            <View style={styles.classList}>
              {filteredClasses.map((cls) => {
                const active = cls.id === classId;
                return (
                  <Pressable
                    key={cls.id}
                    onPress={() => setClassId(cls.id)}
                    style={[
                      styles.classRow,
                      {
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active ? colors.brandSoft : colors.subtle,
                      },
                    ]}
                  >
                    <Text style={[TYPE.body, { fontSize: 13, color: active ? colors.primary : colors.foreground, fontWeight: active ? "600" : "400" }]}>
                      {cls.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Field>

          <Field label="Emergency contact name">
            <Input value={emergencyName} onChangeText={setEmergencyName} placeholder="Parent / Guardian" />
          </Field>
          <Field label="Emergency contact phone">
            <Input value={emergencyPhone} onChangeText={setEmergencyPhone} placeholder="+91 98765 43210" keyboardType="phone-pad" />
          </Field>

          <Button variant="primary" size="lg" block label="Continue to home pin" onPress={goStep2} />
        </Card>
      ) : step === 2 ? (
        <Card>
          <SectionTitle>Pin your home location</SectionTitle>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
            Tap anywhere on the map to drop your home pin, or tap Use my location.
          </Text>

          <View style={[styles.mapWrap, { borderColor: colors.border }]}>
            <TransitMap
              homeCoords={home}
              stops={mapStops}
              onMapPress={pickHomeCoords}
              onStopPress={(s) => setStopId(s.id)}
            />
          </View>

          <Button
            variant="secondary"
            label="Use my location"
            icon={<LocateFixed size={17} color={colors.success} />}
            onPress={() => void useMyLocation()}
          />

          <Field label="Home address / landmark">
            <Input value={address} onChangeText={setAddress} placeholder="House no., street, locality" />
          </Field>

          <SectionTitle>Choose pickup stop</SectionTitle>
          {loadingStops ? (
            <ActivityIndicator color={colors.primary} />
          ) : pickups.length === 0 ? (
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
              Place your home pin to load nearby stops and zone fees.
            </Text>
          ) : (
            <View style={{ gap: 8 }}>
              {pickups.slice(0, 8).map((p) => {
                const active = p.stopId === stopId;
                return (
                  <Pressable
                    key={p.stopId}
                    onPress={() => setStopId(p.stopId)}
                    style={[
                      styles.stopCard,
                      {
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: active ? colors.brandSoft : colors.subtle,
                      },
                    ]}
                  >
                    <MapPin size={16} color={active ? colors.primary : colors.mutedForeground} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{p.name}</Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                        {[
                          p.routeName,
                          p.zoneName,
                          p.distanceKm != null ? `${p.distanceKm.toFixed(1)} km` : null,
                          p.semesterFee != null ? `₹${p.semesterFee}/sem` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          <View style={styles.btnRow}>
            <Button variant="secondary" label="Back" onPress={() => setStep(1)} style={{ flex: 1 }} />
            <Button
              variant="primary"
              size="lg"
              loading={busy}
              label="Save & continue"
              onPress={() => void saveProfileAndContinue()}
              style={{ flex: 2 }}
            />
          </View>
        </Card>
      ) : step === 3 ? (
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ShieldCheck size={18} color={colors.primary} />
            <SectionTitle>Live pass photo &amp; Face ID</SectionTitle>
          </View>
          <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
            {faceRequired
              ? "Face ID is enabled on your campus. Follow the 3 angles below to register your pass."
              : "Take one live pass photo, or enable Face ID for automatic camera check-in."}
          </Text>

          {!camPerm ? (
            <ActivityIndicator color={colors.primary} />
          ) : !camPerm.granted ? (
            <EmptyState
              icon={<Camera size={26} color={colors.primary} />}
              title="Camera permission needed"
              description="Allow front camera access to capture your live pass photo."
              action={<Button label="Enable camera" onPress={() => void requestCamPerm()} />}
            />
          ) : (
            <>
              <View style={[styles.cameraBox, { borderColor: colors.primary }]}>
                <CameraView ref={cameraRef} style={{ flex: 1 }} facing="front" />
              </View>

              <Badge tone="brand">{anglePrompt}</Badge>

              <Pressable
                onPress={() => setConsentChecked((v) => !v)}
                style={[
                  styles.consentRow,
                  {
                    borderColor: consentChecked ? colors.primary : colors.border,
                    backgroundColor: consentChecked ? colors.brandSoft : colors.subtle,
                  },
                ]}
              >
                <Text style={[TYPE.label, { color: colors.foreground, lineHeight: 18 }]}>
                  {consentChecked ? "✓ " : "☐ "}
                  {CONSENT_SUMMARY}
                </Text>
              </Pressable>

              {frames.length < 3 ? (
                <Button
                  variant="primary"
                  size="lg"
                  block
                  loading={capturing}
                  label={`Capture photo ${frames.length + 1} of 3`}
                  onPress={() => void captureFrame(false)}
                />
              ) : (
                <Button
                  variant="success"
                  size="lg"
                  block
                  loading={busy}
                  label="Save Face ID & finish"
                  onPress={() => void submitFaceId()}
                />
              )}

              <View style={styles.btnRow}>
                {frames.length > 0 ? (
                  <Button variant="secondary" label="Retake photos" onPress={() => void startNewChallenge()} style={{ flex: 1 }} />
                ) : null}
                {!faceRequired ? (
                  <Button
                    variant="secondary"
                    loading={capturing}
                    label="Pass photo only"
                    onPress={() => void captureFrame(true)}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </View>
            </>
          )}
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon={<CheckCircle2 size={30} color={colors.success} />}
            title="Onboarding complete"
            description="Your profile, home stop, and live pass photo are saved. Continue to activate your pass or view your commute."
            action={
              <View style={styles.btnRow}>
                <Button variant="primary" label="Open wallet & plan" onPress={() => router.replace(to("wallet"))} />
                <Button variant="secondary" label="My Commute" onPress={() => router.replace(to(""))} />
              </View>
            }
          />
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  stepBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    borderWidth: 1,
    justifyContent: "center",
  },
  classList: { gap: 6, marginTop: 6, maxHeight: 200 },
  classRow: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: RADII.control,
    borderWidth: 1,
    justifyContent: "center",
  },
  mapWrap: { height: 240, borderRadius: RADII.card, overflow: "hidden", borderWidth: 1 },
  stopCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 52,
    padding: 12,
    borderRadius: RADII.control,
    borderWidth: 1,
  },
  cameraBox: {
    width: "100%",
    maxWidth: 320,
    aspectRatio: 3 / 4,
    alignSelf: "center",
    borderRadius: RADII.card,
    overflow: "hidden",
    borderWidth: 2,
    backgroundColor: "#000000",
  },
  consentRow: {
    borderRadius: RADII.control,
    borderWidth: 1,
    padding: 12,
  },
  btnRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
});
