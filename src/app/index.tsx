import { Redirect } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import { portalHref } from "@/navigation/hrefs";
import { roleFitsThisApp } from "@/lib/app-variant";

/** App start: open the signed-in user's own portal. */
export default function Index() {
  const { user } = useAuth();
  if (!user) return <Redirect href="/login" />;
  return <Redirect href={roleFitsThisApp(user.role) ? portalHref(user.role) : "/wrong-app"} />;
}
