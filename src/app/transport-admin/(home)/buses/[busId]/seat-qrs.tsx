import { Redirect } from "expo-router";
/** Seat QR stickers are retired (platform docs/BOARDING_LAYERS.md). Old links open the bus list. */
export default function Route() {
  return <Redirect href="/transport-admin/buses" />;
}
