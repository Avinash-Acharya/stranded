/**
 * Browser-side PostHog config (Sep 2026).
 *
 * Until this shipped, every event in the project came from the two Workers.
 * That was a defensible choice for the *product* surfaces - a chat turn is
 * not something a browser should be trusted to report - but it left the
 * entire top of the funnel unmeasured. The project had zero `$pageview` and
 * zero `$identify` rows over its whole history: nothing could answer "did
 * anyone visit stranded.page today", "where did they come from", or "how far
 * down the landing page did they get before leaving", and PostHog's own
 * starter dashboard, Web Analytics and Session Replay were all switched on
 * and receiving nothing. Seven blank tiles is what "PostHog is unreadable"
 * actually was.
 *
 * The server-side rules in `analytics.ts` still hold and are not relaxed
 * here: a browser event is a dimension (a path, a referrer, a device), never
 * a payload. Nothing on an authenticated screen is autocaptured - see
 * `analytics-provider.tsx` for the mask settings that enforce it.
 */

/**
 * The PostHog *project* API key.
 *
 * Committed deliberately, and it is not a secret: a project key is a
 * write-only ingestion key that every PostHog customer ships inside their
 * browser bundle. The same value is already a plain `vars` entry in
 * `apps/web/wrangler.jsonc` and `apps/agent/wrangler.jsonc` for exactly that
 * reason. The key that *reads* data is a personal API key and appears
 * nowhere in this repo.
 *
 * One project for both environments, so one key - `environmentFromHost`
 * below is what keeps preview traffic out of production numbers.
 */
export const POSTHOG_PROJECT_KEY = "phc_zwfthHYDibruSYFQcigaLDMc2HhMhCK6NDhaP7ERswCu";

/**
 * Where the browser sends events.
 *
 * A same-origin path, not `us.i.posthog.com`, rewritten to PostHog by
 * `next.config.ts`. This audience is developers, who block third-party
 * analytics at a far higher rate than the general population - a direct
 * integration would silently lose a large and *unknowable* share of exactly
 * the visitors we most want to count, and an unknowable loss is worse than a
 * known one because it cannot be corrected for. Server-side capture never
 * had this problem, which is why the product-health dashboard's description
 * still says ad blockers do not affect it; that claim is now true of the
 * Worker events only.
 *
 * **Not `/ingest`, deliberately.** PostHog's own proxy guide warns against
 * an obvious path ("/analytics, /tracking, /telemetry, /posthog ... blockers
 * will catch them") and `/ingest` is the placeholder that guide ships, which
 * is precisely why blocklists now carry it. If this one is ever caught, the
 * fix is to change this constant and the three rules in `next.config.ts`
 * that mirror it - nothing else refers to the path.
 */
export const POSTHOG_INGEST_PATH = "/relay";

/** Where the toolbar and "view in PostHog" links point. Must be the real
 *  host, not the proxy - only ingestion goes through `/ingest`. */
export const POSTHOG_UI_HOST = "https://us.posthog.com";

/** Matches `UNKNOWN_ENVIRONMENT` in analytics.ts, so a browser event and a
 *  Worker event that cannot name their environment agree on what to call it
 *  and land in the same bucket rather than two. */
export const UNKNOWN_ENVIRONMENT = "unknown";

/**
 * Which deployment a page load belongs to, from the hostname it was served
 * from.
 *
 * Derived at *runtime* rather than inlined from a `NEXT_PUBLIC_` variable at
 * build time, and that is the whole point. `npm run deploy` and
 * `npm run deploy:preview` run the same `next build`, so a baked-in value
 * would be identical in both Workers - preview traffic would report itself
 * as production and there would be no symptom, which is precisely the
 * failure `analytics.ts` refuses to default to "production" to avoid. The
 * hostname cannot be wrong about which Worker answered.
 *
 * Unrecognised hosts (a `workers.dev` URL, a future domain) return "unknown"
 * rather than guessing. Same rule as the server: an unlabelled deploy showing
 * up as production is how preview data quietly becomes production data.
 */
export function environmentFromHost(hostname: string): string {
  const host = hostname.toLowerCase();
  if (host === "stranded.page" || host === "feedback.stranded.page") return "production";
  if (host === "preview.stranded.page") return "preview";
  if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost")) {
    return "development";
  }
  return UNKNOWN_ENVIRONMENT;
}

/**
 * Whether to start PostHog at all for this page load.
 *
 * Off in local development, deliberately. `next dev` reloads on every
 * keystroke and each reload is a fresh pageview; a week of building the
 * landing page would outweigh every real visitor the site has had. The
 * "development" value above still exists because it is what this function
 * *checks*, and because a build served from localhost that somehow did
 * initialise should be labelled rather than silently counted.
 */
export function analyticsEnabledForHost(hostname: string): boolean {
  const environment = environmentFromHost(hostname);
  return environment === "production" || environment === "preview";
}

/**
 * The URL to report for a page load, with anything identifying stripped.
 *
 * Two separate jobs, both required before a browser URL may be sent
 * anywhere:
 *
 * - **The query string is dropped except for attribution keys.** Real URLs in
 *   this product carry `?next=`, `?id=` (an invitation id, which is a
 *   credential - anyone holding it can join a team), `?token=` and `?state=`
 *   from OAuth callbacks. `utm_*`, `ref` and `gclid` are the only keys worth
 *   keeping and the only ones kept.
 * - **Ids in the path are collapsed to `:name`.** `/agents/billing-bot` is a
 *   name a human typed, which analytics.ts's header forbids sending; it is
 *   also unbounded cardinality, so a Top Pages table would be one row per
 *   agent per team rather than one row per screen. `/agents/:name` is the
 *   dimension actually wanted.
 */
const ATTRIBUTION_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "ref",
  "gclid",
  "fbclid",
]);

/** Path segments after these are an id or a human-typed name, never a route.
 *  Not "org": `/org/billing` and `/org/new` are pages, and collapsing them to
 *  `/org/:name` hid which one was opened (26 Sep 2026). */
const DYNAMIC_PARENTS = new Set(["agents", "t", "a", "invite", "accept-invite"]);

export function sanitizePath(pathname: string): string {
  const segments = pathname.split("/");
  return segments
    .map((segment, i) => {
      if (i === 0 || segment.length === 0) return segment;
      return DYNAMIC_PARENTS.has(segments[i - 1]) ? ":name" : segment;
    })
    .join("/");
}

export function sanitizeSearch(search: string): string {
  const kept = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(search)) {
    if (ATTRIBUTION_PARAMS.has(key.toLowerCase())) kept.append(key, value);
  }
  const query = kept.toString();
  return query.length > 0 ? `?${query}` : "";
}

/** The `$current_url` to report, given a full location. Origin is kept -
 *  it is the environment and the feedback board's subdomain, both wanted. */
export function sanitizeUrl(origin: string, pathname: string, search: string): string {
  return `${origin}${sanitizePath(pathname)}${sanitizeSearch(search)}`;
}

/* --------------------------------------------------- the global scrubber */

/**
 * Every URL-shaped property on every event, scrubbed.
 *
 * **Sanitising at the `capture()` call site is not enough, and preview proved
 * it.** The first version of this file cleaned `$current_url` where the
 * pageview was sent, and a test load of
 * `/?utm_source=verify&id=should_be_stripped` produced a correct `$pageview`
 * sitting next to a `$web_vitals` carrying the raw query string, id and all.
 * Autocaptured events are assembled inside the SDK from `window.location`
 * and never pass through any of our code - so the scrub has to be a property
 * of the *client*, not of the call. `sanitize_properties` is the one hook
 * that runs on all of them, `$snapshot` and `$pageleave` included.
 *
 * URL keys are matched by shape rather than listed, because the list is the
 * SDK's and it grows: anything ending `_url`, plus the four PostHog spells
 * differently. Pathname keys get `sanitizePath` alone.
 *
 * A foreign referrer is left exactly as it is - it is somebody else's URL and
 * the whole point of the property - but one pointing back at our own origin
 * is scrubbed, because an invitation link is the most likely internal
 * referrer there is.
 */
const PATHNAME_KEYS = new Set([
  "$pathname",
  "$initial_pathname",
  "$prev_pageview_pathname",
  "$session_entry_pathname",
]);

const EXTRA_URL_KEYS = new Set([
  "$current_url",
  "$referrer",
  "$initial_referrer",
  "$session_entry_referrer",
]);

function isUrlKey(key: string): boolean {
  return key.endsWith("_url") || key.endsWith("_URL") || EXTRA_URL_KEYS.has(key);
}

/** Scrub one URL string against the origin we are served from. Anything that
 *  is not a parseable absolute URL (`$direct`, an empty string, a relative
 *  path PostHog occasionally stores) is returned untouched - guessing at a
 *  shape we do not recognise is how a property gets silently destroyed. */
export function sanitizeUrlProperty(value: string, origin: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return value;
  }
  if (parsed.origin !== origin) return value;
  return sanitizeUrl(parsed.origin, parsed.pathname, parsed.search);
}

export function sanitizeEventProperties<T extends Record<string, unknown>>(
  properties: T,
  origin: string,
): T {
  for (const [key, value] of Object.entries(properties)) {
    if (typeof value !== "string") continue;
    if (isUrlKey(key)) {
      (properties as Record<string, unknown>)[key] = sanitizeUrlProperty(value, origin);
    } else if (PATHNAME_KEYS.has(key)) {
      (properties as Record<string, unknown>)[key] = sanitizePath(value);
    }
  }
  return properties;
}
