/**
 * The `slug` a new team is created with.
 *
 * Pure and DI-free on purpose, same reason as safe-next.ts and mcp-team.ts:
 * this repo's vitest has no @cloudflare/vitest-pool-workers, so a function
 * that takes a name and returns candidates is the only shape that is
 * actually testable - and this one is worth testing, because its failure
 * mode is a dead end on the first screen of onboarding.
 */
export function slugify(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * `organization.slug` is UNIQUE across the whole deployment (schema.ts), not
 * per user - it is the `{team}` segment of the MCP endpoint
 * (`/api/mcp/t/{slug}`, lib/mcp-team.ts), which has to name one team
 * globally. So the second team called "Acme" *anywhere in the product*
 * collided, better-auth answered ORGANIZATION_ALREADY_EXISTS, and this page
 * rendered its generic "Could not create organization": an unactionable dead
 * end on the first screen of onboarding, about a name the person has every
 * right to use.
 *
 * Suffixing beats refusing. The team keeps the name that was typed - only
 * the slug moves - and nobody types a slug from memory: the connect URL is
 * only ever copied from the UI, which builds it through mcpTeamUrl(). It
 * also avoids telling a stranger that some other team holds that name.
 *
 * The suffix is random rather than `-2`, `-3`: a counter has to be probed
 * upward, which both leaks how many teams share a name and burns the attempt
 * budget on a popular one. Four attempts and no more - an unbounded retry
 * against a shared unique index is how a form spins forever - and the last
 * failure still surfaces better-auth's own message rather than a fifth try.
 */
const SLUG_ATTEMPTS = 4;

/**
 * Slugs a team may not hold, for two unrelated reasons that happen to want
 * the same list (pivot doc §10).
 *
 * 1. ROUTE COLLISION - the dead end. Agents are served from
 *    `/{team}/{agent}`, which is the lowest-priority match in the router: a
 *    literal top-level route always wins. So a team whose slug is `chat` or
 *    `login` has agents at URLs that resolve to somebody else's page, with no
 *    error and nothing to debug. Not a security problem - a broken product
 *    for exactly one team, discovered after they have shared the link.
 *
 * 2. IMPERSONATION - the abuse half, and the reason the list is generous.
 *    `stranded.page/admin/...`, `/security/...`, `/billing/...` and
 *    `/support/...` are URLs that read as ours, on our apex, complete with
 *    our certificate, hosting a chat box someone else wrote. Free hosting
 *    with open signup is what makes that worth doing to us, and a flagged
 *    apex breaks every agent at once (which is the accepted cost of the
 *    paths-not-subdomains call, so the mitigation belongs here).
 *
 * WHY IT RESERVES MORE THAN THE ROUTES THAT EXIST TODAY. The cost is wildly
 * asymmetric. Reserving a word nobody wanted costs one random suffix on one
 * team's slug, which nobody types from memory anyway (the doc comment above
 * explains why). *Failing* to reserve one is discovered the day we ship the
 * route - by which point a live team owns the slug, their MCP endpoint URL
 * is built from it, and the only fixes are breaking their integration or
 * abandoning the route name. So the plausible-future words are in.
 *
 * `www`, `mail` and `_next` are here despite not being routes: the first two
 * because a hostname pasted as a path is a routine copy/paste error to land
 * on, and `_next` because it is Next.js's own asset prefix.
 *
 * A few entries (`_next`, `.well-known`) cannot be produced by slugify() at
 * all, since it strips everything outside [a-z0-9-]. They are here for the
 * server-side check in auth.ts, which sees whatever slug the request carried
 * rather than something this module built - LITERAL_ROUTE_SLUGS below marks
 * them so the test that keeps this list honest knows to skip them.
 */
export const RESERVED_TEAM_SLUGS: ReadonlySet<string> = new Set([
  // Every top-level route in app/ today. Keep in step when one is added.
  "accept-invite",
  "activity",
  "agents",
  "api",
  "approvals",
  "blog",
  "chat",
  "connections",
  "contact",
  "directory",
  "docs",
  "faq",
  "feedback",
  "login",
  "oauth",
  "memory",
  "onboarding",
  "org",
  "overview",
  "privacy",
  "reset-password",
  "signup",
  "terms",
  ".well-known",
  // Structural, not routes.
  "_next",
  "static",
  "public",
  "assets",
  "well-known",
  "www",
  "mail",
  // Impersonation bait - reason 2 above.
  "admin",
  "account",
  "accounts",
  "auth",
  "billing",
  "security",
  "support",
  "help",
  "official",
  "verify",
  "signin",
  "sign-in",
  "sign-up",
  "logout",
  "password",
  "payment",
  "payments",
  "invoice",
  "stranded",
  // Plausible future routes - reserved because reclaiming one is not free.
  "about",
  "dashboard",
  "explore",
  "home",
  "listing",
  "listings",
  "marketplace",
  "new",
  "pricing",
  "settings",
  "status",
  "store",
  "team",
  "teams",
  "user",
  "users",
]);

/**
 * Reserved entries that slugify() can never produce, so they only ever match
 * a slug that arrived from outside this module. See the note above.
 */
export const LITERAL_ROUTE_SLUGS: ReadonlySet<string> = new Set(["_next", ".well-known"]);

export function isReservedSlug(slug: string): boolean {
  return RESERVED_TEAM_SLUGS.has(slug);
}

export function slugCandidates(name: string): string[] {
  // A name with no ASCII letters or digits at all ("日本語", an emoji) slugifies
  // to the empty string, which is not a route segment and would have made an
  // unreachable MCP endpoint. It has always been able to happen here.
  const base = slugify(name) || "team";
  // A reserved base never gets offered bare - the suffixed candidates are the
  // whole list instead. Same trade as a collision: the team keeps the name it
  // typed and only the slug moves, rather than being refused a legitimate
  // name ("Chat", "Docs", "Support" are all real team names) on the first
  // screen of onboarding.
  const offerBase = !isReservedSlug(base);
  return Array.from({ length: SLUG_ATTEMPTS }, (_, i) =>
    i === 0 && offerBase ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`,
  );
}
