/** Help links (pure; unit-tested). */
/** "/admin/users" → "users"; "/super-admin" → "". The app keeps the web paths, so the last segment is the screen. */
export function screenOf(href: string): string {
  const parts = href.split(/[?#]/)[0].split("/").filter(Boolean);
  return parts.length > 1 ? parts.slice(1).join("/") : "";
}
