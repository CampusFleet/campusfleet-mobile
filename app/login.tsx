import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { BRAND_COLOR } from "@/lib/config";
import { sendEmailOtp, verifyEmailOtp } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { useResponsiveLayout } from "@/lib/layout";

export default function LoginScreen() {
  const router = useRouter();
  const { applySession } = useAuth();
  const { isTablet } = useResponsiveLayout();
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSend = async () => {
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy(true);
    try {
      await sendEmailOtp(clean);
      setStep("otp");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async () => {
    setError(null);
    if (!/^\d{6}$/.test(otp.trim())) {
      setError("Enter the 6-digit code sent to your email.");
      return;
    }
    setBusy(true);
    try {
      const session = await verifyEmailOtp(email, otp);
      await applySession(session);
      router.replace("/(tabs)");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.card, isTablet && styles.cardTablet]}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>CampusFleet</Text>
        </View>
        <Text style={styles.title}>
          {step === "email" ? "Sign in to your ride" : "Enter verification code"}
        </Text>
        <Text style={styles.subtitle}>
          {step === "email"
            ? "Use your college email address to receive a 6-digit sign-in code."
            : `We sent a 6-digit code to ${email.trim().toLowerCase()}.`}
        </Text>

        {step === "email" ? (
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@college.edu"
            placeholderTextColor="#9ca3af"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
        ) : (
          <TextInput
            value={otp}
            onChangeText={(v) => setOtp(v.replace(/\D/g, "").slice(0, 6))}
            placeholder="123456"
            placeholderTextColor="#9ca3af"
            keyboardType="number-pad"
            maxLength={6}
            style={[styles.input, styles.otpInput]}
          />
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          onPress={step === "email" ? handleSend : handleVerify}
          disabled={busy}
          style={[styles.button, busy && styles.buttonDisabled]}
        >
          {busy ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.buttonText}>
              {step === "email" ? "Send code" : "Verify & sign in"}
            </Text>
          )}
        </Pressable>

        {step === "otp" && (
          <Pressable
            onPress={() => {
              setStep("email");
              setOtp("");
              setError(null);
            }}
            style={styles.linkBtn}
          >
            <Text style={styles.linkText}>Use a different email</Text>
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#f5f3ff",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 24,
    gap: 14,
    borderWidth: 1,
    borderColor: "#e9d5ff",
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
  },
  cardTablet: {
    padding: 32,
  },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: "#ede9fe",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgeText: { color: BRAND_COLOR, fontWeight: "700", fontSize: 13 },
  title: { fontSize: 24, fontWeight: "800", color: "#111827" },
  subtitle: { fontSize: 14, color: "#6b7280", lineHeight: 20 },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
    color: "#111827",
    backgroundColor: "#f9fafb",
  },
  otpInput: { letterSpacing: 8, fontSize: 22, fontWeight: "700", textAlign: "center" },
  error: { color: "#b91c1c", fontSize: 13, fontWeight: "500" },
  button: {
    backgroundColor: BRAND_COLOR,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  buttonDisabled: { opacity: 0.65 },
  buttonText: { color: "#ffffff", fontWeight: "700", fontSize: 16 },
  linkBtn: { alignItems: "center", paddingVertical: 8 },
  linkText: { color: BRAND_COLOR, fontWeight: "600", fontSize: 14 },
});
