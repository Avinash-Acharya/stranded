// THE PRIVATE SURFACE, BY FIRST PATH SEGMENT (27 Sep 2026). robots.txt keeps
// crawlers off these and Google Analytics never reports them. One list, so a
// route added to one cannot be forgotten in the other.
//
// Every entry is a first segment a real route already owns and so cannot be a
// team slug - `/<team>/<agent>` listings are public and must stay that way.
export const PRIVATE_PREFIXES = [
  // The API, including every `/api/me/*` and `/api/team/*` proxy.
  "/api/",
  // The builder's app.
  "/agents",
  "/overview",
  "/activity",
  "/connections",
  "/memory",
  "/chat",
  "/org",
  "/onboarding",
  // The customer's dashboard, including every agent's chat under it.
  "/dashboard",
  // Sign-in surfaces. They resolve for a stranger, but arriving at one from
  // a search result is never what somebody was looking for.
  "/login",
  "/accept-invite",
] as const;

/** Paths that are public pages but carry a credential or consent flow in
 *  their address, so analytics skips them even though crawlers may fetch them. */
const UNTRACKED_PREFIXES = ["/oauth", "/reset-password"];

function under(pathname: string, prefix: string): boolean {
  const root = prefix.replace(/\/$/, "");
  return pathname === root || pathname.startsWith(`${root}/`);
}

/** May a third-party analytics script see this page at all? */
export function isTrackablePublicPath(pathname: string): boolean {
  return ![...PRIVATE_PREFIXES, ...UNTRACKED_PREFIXES].some((p) => under(pathname, p));
}
