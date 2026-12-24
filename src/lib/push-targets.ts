/**
 * Where a tapped push goes (pure). The server sends a web path in `data.url`; `appHref` maps it into the user's
 * portal. When a push has no url, its `kind` decides: FUEL_DROP (platform src/lib/fuel/poll.ts) opens the fuel
 * event on the transport admin's Fuel screen.
 */
export function pushTargetUrl(data: Record<string, unknown> | null | undefined): string | null {
  if (!data) return null;
  if (typeof data.url === "string" && data.url && data.url !== "/") return data.url;
  if (data.kind === "FUEL_DROP" && typeof data.eventId === "string" && data.eventId)
    return `/transport-admin/fuel?tab=events&event=${encodeURIComponent(data.eventId)}`;
  return typeof data.url === "string" && data.url ? data.url : null;
}
