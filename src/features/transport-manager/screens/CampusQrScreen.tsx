/**
 * /transport-manager/campus-qr (web /transport-manager/campus-qr), spec platform docs/BOARDING_LAYERS.md layer 4:
 * the manager's rolling campus code. Any student of the campus scans it and is marked on their own allocated bus for
 * the shift now. The code is refetched as each step ends; the list of today's check-ins polls every 5 s.
 */
import { useState } from "react";
import { Modal, Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import QRCode from "react-native-qrcode-svg";
import { Maximize2, Minimize2, QrCode, UserCheck } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, QueryState, Screen, SectionTitle, Skeleton } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useCampusCheckIns, useCampusToken } from "../api";
import { CAMPUS_CHECK_INS_EMPTY, CAMPUS_QR_TITLE, campusCheckInRow, campusCheckInsHeading, campusQrSubtitle } from "../logic";
export function CampusQrScreen() {
  const { colors } = useTheme();
  const token = useCampusToken();
  const checkIns = useCampusCheckIns();
  const [full, setFull] = useState(false);
  const campusName = token.data?.campusName ?? token.data?.payload.campusName ?? null;
  return (
    <Screen onRefresh={() => Promise.all([token.refetch(), checkIns.refetch()])}>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" style={[TYPE.pageTitle, { color: colors.foreground }]}>{CAMPUS_QR_TITLE}</Text>
        <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{campusQrSubtitle(campusName, token.data?.payload.stepSeconds ?? 2)}</Text>
      </View>
      <Button variant="secondary" label="Full screen" icon={<Maximize2 size={16} color={colors.foreground} />} onPress={() => setFull(true)} />
      <CampusCode query={token} />
      <Modal visible={full} animationType="fade" onRequestClose={() => setFull(false)} supportedOrientations={["portrait", "landscape"]}>
        <FullScreen onClose={() => setFull(false)}>
          <CampusCode query={token} big />
        </FullScreen>
      </Modal>
      <QueryState query={checkIns} skeleton={<Skeleton lines={3} />}>
        {(items) => (
          <View style={{ gap: SPACING.sm }}>
            <SectionTitle>{campusCheckInsHeading(items.length)}</SectionTitle>
            {items.length === 0 ? (
              <Card>
                <EmptyState icon={<UserCheck size={24} color={colors.mutedForeground} />} title={CAMPUS_CHECK_INS_EMPTY} description="Students who scan this QR show here with their bus and seat." />
              </Card>
            ) : (
              <Card>
                {items.map((c, i) => (
                  <Text key={`${c.studentIdCode ?? c.name}-${c.at}-${i}`} style={[TYPE.body, styles.row, { color: colors.foreground, borderTopColor: colors.border, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 }]}>
                    {campusCheckInRow(c)}
                  </Text>
                ))}
              </Card>
            )}
          </View>
        )}
      </QueryState>
    </Screen>
  );
}
function CampusCode({ query: q, big = false }: { query: ReturnType<typeof useCampusToken>; big?: boolean }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const size = Math.min(big ? Math.min(width, height) - 160 : Math.min(width - 96, 300), 520);
  return (
    <QueryState
      query={q}
      skeleton={
        <Card>
          <Skeleton lines={1} height={size} />
        </Card>
      }
    >
      {(t) => (
        <Card style={{ alignItems: "center" }}>
          <Badge tone="green" dot>Live</Badge>
          {/* QR stays black on white in every theme so phone cameras can read it. */}
          <View style={styles.qrWhite} accessible accessibilityRole="image" accessibilityLabel="Campus check-in QR" testID="campus-qr">
            <QRCode value={t.payload.qrPayloadString} size={size} ecl="M" color="#000000" backgroundColor="#ffffff" />
          </View>
          <View style={styles.hint}>
            <QrCode size={14} color={colors.mutedForeground} />
            <Text style={[TYPE.label, { color: colors.mutedForeground, flexShrink: 1 }]}>Students scan it in the CampusFleet app. It marks them on their own bus.</Text>
          </View>
          <Text style={[TYPE.label, { color: colors.mutedForeground, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" }]} numberOfLines={1}>{`Code ${t.payload.token}`}</Text>
          {q.isError ? <Alert tone="warning">Could not refresh the code. Check the connection.</Alert> : null}
        </Card>
      )}
    </QueryState>
  );
}
function FullScreen({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + SPACING.md, paddingBottom: insets.bottom + SPACING.md, paddingHorizontal: SPACING.lg, gap: SPACING.md, justifyContent: "center" }}>
      {children}
      <Button variant="secondary" size="lg" label="Exit full screen" icon={<Minimize2 size={18} color={colors.foreground} />} onPress={onClose} />
    </View>
  );
}
const styles = StyleSheet.create({
  qrWhite: { backgroundColor: "#ffffff", padding: 12, borderRadius: RADII.card },
  hint: { flexDirection: "row", alignItems: "center", gap: 6 },
  row: { paddingVertical: SPACING.sm },
});
