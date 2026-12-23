import { Redirect } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import { portalHref } from "@/navigation/hrefs";

/** App start: open the signed-in user's own portal. */
export default function Index() {
  const { user } = useAuth();
  return <Redirect href={user ? portalHref(user.role) : "/login"} />;
}
