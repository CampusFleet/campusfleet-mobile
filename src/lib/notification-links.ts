/**
 * Tapping a push notification opens the screen it is about. The server sends web paths in `data.url`
 * (e.g. `/portal/qr`); `appHref` maps them into the user's own portal. Call-style rings (roll call, SOS) are
 * handled by RingingModal instead, so they are skipped here.
 */
import { useEffect } from "react";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { extractRing } from "@/components/RingingModal";
import { appHref } from "@/navigation/hrefs";
import { pushTargetUrl } from "@/lib/push-targets";


export function useNotificationLinks(role: string | null | undefined) {
  useEffect(() => {
    if (!role) return;
    const open = (n: Notifications.Notification) => {
      if (extractRing(n.request.content)) return;
      const data = n.request.content.data as Record<string, unknown> | undefined;
      const url = pushTargetUrl(data);
      if (!url) return;
      router.push(appHref(url, role));
      Notifications.clearLastNotificationResponse();
    };
    const last = Notifications.getLastNotificationResponse();
    if (last?.notification) open(last.notification);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification));
    return () => sub.remove();
  }, [role]);
}
