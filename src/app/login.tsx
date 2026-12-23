import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ArrowRight, Moon, ShieldCheck, Sun } from "lucide-react-native";
import { BrandMark, GoogleMark } from "@/components/BrandMark";
import { Alert, Button, Field, IconButton, Input } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { sendEmailOtp, signInWithGoogle, signInWithGoogleBrowser, verifyEmailOtp, type StoredSession } from "@/lib/auth";
import { useAuth } from "@/lib/auth-context";
import { useResponsiveLayout } from "@/lib/layout";
import { useTheme } from "@/lib/theme-context";

const RESEND_SECONDS = 30;

export default function LoginScreen() {
  const router = useRouter();
  const { applySession } = useAuth();
  const { isTablet } = useResponsiveLayout();
  const { colors, isDark, setMode } = useTheme();

  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Shown after a native Google error: let the user choose the browser (never opened on its own). */
  const [googleFallback, setGoogleFallback] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const finish = async (session: StoredSession) => {
    await applySession(session);
    router.replace("/");
  };

  const handleGoogle = async () => {
    setError(null);
    setGoogleFallback(null);
    setGoogleBusy(true);
    try {
      const outcome = await signInWithGoogle();
      if (outcome.kind === "session") await finish(outcome.session);
      else if (outcome.kind === "error") {
        setError(outcome.message);
        setGoogleFallback(outcome.code);
      }
    } catch (e) {
      setError((e as Error).message || "Google sign-in failed. Try again.");
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleGoogleBrowser = async () => {
    setError(null);
    setGoogleFallback(null);
    setGoogleBusy(true);
    try {
      const session = await signInWithGoogleBrowser();
      if (session) await finish(session);
    } catch (e) {
      setError((e as Error).message || "Google sign-in failed. Try again.");
    } finally {
      setGoogleBusy(false);
    }
  };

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
      setResendIn(RESEND_SECONDS);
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
      router.replace("/");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.topBar}>
        <BrandMark size="sm" />
        <IconButton
          label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          variant="ghost"
          onPress={() => setMode(isDark ? "light" : "dark")}
          icon={
            isDark ? (
              <Sun size={20} color={colors.foreground} />
            ) : (
              <Moon size={20} color={colors.foreground} />
            )
          }
        />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.scroll, isTablet && styles.scrollTablet]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.formWrap}>
            <View style={styles.headingBlock}>
              <Text style={[TYPE.pageTitle, { fontSize: 26, color: colors.foreground }]}>
                {step === "email" ? "Sign in" : "Enter your code"}
              </Text>
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                {step === "email"
                  ? "Use Google or a code sent to your email."
                  : `We sent a 6-digit code to ${email.trim().toLowerCase()}.`}
              </Text>
            </View>

            {error ? <Alert tone="danger">{googleFallback ? `${error} (code ${googleFallback})` : error}</Alert> : null}

            {step === "email" ? (
              <View style={styles.stack}>
                <Button
                  variant="secondary"
                  size="lg"
                  block
                  loading={googleBusy}
                  disabled={busy}
                  onPress={() => void handleGoogle()}
                  icon={!googleBusy ? <GoogleMark size={20} /> : undefined}
                  label="Continue with Google"
                />
                {googleFallback ? (
                  <Button variant="ghost" block disabled={googleBusy} onPress={() => void handleGoogleBrowser()} label="Use the browser instead" />
                ) : null}

                <View style={styles.dividerRow}>
                  <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
                  <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                    or use your institution email
                  </Text>
                  <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
                </View>

                <Field label="Email address">
                  <Input
                    value={email}
                    onChangeText={setEmail}
                    placeholder="name@gehu.ac.in"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    textContentType="emailAddress"
                    returnKeyType="send"
                    onSubmitEditing={() => void handleSend()}
                  />
                </Field>

                <Button
                  variant="primary"
                  size="lg"
                  block
                  loading={busy}
                  disabled={!email.trim() || googleBusy}
                  onPress={() => void handleSend()}
                  label={busy ? "Sending code…" : "Send sign-in code"}
                  icon={!busy ? <ArrowRight size={18} color={colors.primaryForeground} /> : undefined}
                />
              </View>
            ) : (
              <View style={styles.stack}>
                <Field label="6-digit code" hint="Paste or autofill the code from your inbox.">
                  <Input
                    value={otp}
                    onChangeText={(v) => setOtp(v.replace(/\D/g, "").slice(0, 6))}
                    placeholder="······"
                    keyboardType="number-pad"
                    maxLength={6}
                    autoFocus
                    autoComplete="one-time-code"
                    textContentType="oneTimeCode"
                    style={styles.otpInput}
                    returnKeyType="go"
                    onSubmitEditing={() => void handleVerify()}
                  />
                </Field>

                <Button
                  variant="primary"
                  size="lg"
                  block
                  loading={busy}
                  disabled={otp.trim().length !== 6}
                  onPress={() => void handleVerify()}
                  label={busy ? "Verifying…" : "Verify & sign in"}
                />

                <View style={styles.otpLinks}>
                  <Button
                    variant="ghost"
                    disabled={resendIn > 0 || busy}
                    onPress={() => void handleSend()}
                    label={resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
                  />
                  <Button
                    variant="ghost"
                    onPress={() => {
                      setStep("email");
                      setOtp("");
                      setError(null);
                    }}
                    label="Use a different email"
                  />
                </View>
              </View>
            )}

            <View style={styles.footerNote}>
              <ShieldCheck size={16} color={colors.mutedForeground} />
              <Text style={[TYPE.label, { color: colors.mutedForeground }]}>
                Sign in with your institution account
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingBottom: 32,
  },
  scrollTablet: {
    paddingHorizontal: 40,
  },
  formWrap: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    gap: 20,
  },
  headingBlock: {
    gap: 4,
  },
  stack: {
    gap: 16,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  otpInput: {
    minHeight: 56,
    textAlign: "center",
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: 10,
    fontVariant: ["tabular-nums"],
  },
  otpLinks: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
  },
  footerNote: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 8,
  },
});
