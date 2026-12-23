import { Redirect } from "expo-router";
import { usePortalHref } from "@/navigation/hrefs";

/** Web: /super-admin/approvals redirects here too. Special-shift approvals are retired; inter-campus trips replace them. */
export default function Route() {
  const to = usePortalHref();
  return <Redirect href={to("trips")} />;
}
