/** Seat QR codes of one bus (web /transport-admin/buses/[busId]/seat-qrs). Same payload as the web stickers. */
import { Stack } from "expo-router";
import { Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { BusFront } from "lucide-react-native";
import { Alert, Badge, Card, EmptyState, QueryState, Screen } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { useClientState } from "../api";
import { usePaged } from "../components/controls";

export function SeatQrsScreen({ busId }: { busId: number }) {
  const { colors } = useTheme();
  const cs = useClientState();
  const bus = cs.data?.buses.find((b) => b.id === busId) || null;
  const seats = Array.from({ length: bus?.capacity || 0 }, (_, i) => i + 1);
  const paged = usePaged(seats, 24);
  return (
    <Screen onRefresh={() => cs.refetch()}>
      <QueryState query={cs}>
        {() =>
          !bus ? (
            <Card>
              <EmptyState icon={<BusFront size={22} color={colors.mutedForeground} />} title="Bus not found" description="It may have been deleted." />
            </Card>
          ) : (
            <>
              <Stack.Screen options={{ title: `Bus ${bus.busNumber} seat QR codes` }} />
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                {bus.registrationNo} · {bus.capacity} seats
              </Text>
              <Alert tone="info" title="Printing">Print the stickers from the website (Bus fleet → QR → Print seat QR codes). Here you can show a code to a student or check one.</Alert>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
                {paged.items.map((n) => (
                  <Card key={n} style={{ width: 150, alignItems: "center" }}>
                    <Badge>{`Seat ${n}`}</Badge>
                    <View style={{ padding: 8, backgroundColor: "#ffffff", borderRadius: 8 }} accessibilityLabel={`Seat ${n} QR code`}>
                      <QRCode value={JSON.stringify({ type: "SEAT_QR", busId: bus.id, seatId: n, busNumber: bus.busNumber })} size={110} ecl="H" />
                    </View>
                    <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Bus {bus.busNumber}</Text>
                  </Card>
                ))}
              </View>
              {paged.more}
            </>
          )
        }
      </QueryState>
    </Screen>
  );
}
