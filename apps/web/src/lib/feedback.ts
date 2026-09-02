/**
 * The feedback board's rules, kept out of the route handlers.
 *
 * Same shape and the same reason as safe-next.ts and mcp-team.ts: this repo's
 * vitest has no @cloudflare/vitest-pool-workers, so a function that takes
 * values and returns a decision is the only part of a route that can actually
 * be tested. What lives here is everything that is a rule; what stays in the
 * route is the D1 access.
 */
import { safeNext } from "./safe-next";

/**
 * "connection" is the third kind (Sep 2026), and it is a request, not a
 * report: "I want Stranded to talk to X." It exists because the Connections
 * screens can only ever offer the integrations we have already built, and the
 * honest answer to "mine isn't here" was previously nothing at all - the
 * person closed the page and we never learned which tool they wanted.
 *
 * Routing it onto this board rather than into a separate request form is
 * deliberate: the board already has an author, a queue, a status, and votes,
 * and votes are exactly the signal that matters here - which connection do
 * the most teams want. A dedicated form would have needed all four built
 * again, and would have hidden the demand in a mailbox.
 */
export const FEEDBACK_KINDS = ["bug", "feature", "connection"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

/** One place these are named, so the board's filter, its composer and its
 *  badges cannot drift into calling the same kind three things. */
export const FEEDBACK_KIND_LABEL: Record<FeedbackKind, string> = {
  bug: "Bug",
  feature: "Feature",
  connection: "Connection",
};

/**
 * The turnaround we promise on a connection request, stated once.
 *
 * It is a promise made to a user in the product, so it lives next to the kind
 * it belongs to rather than being retyped in each place that makes it - the
 * failure mode of a promise written in three components is that two of them
 * get updated when it changes.
 */
export const CONNECTION_TURNAROUND = "8 hours or less";

export const FEEDBACK_STATUSES = ["open", "planned", "shipped", "declined"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export const FEEDBACK_SORTS = ["top", "new"] as const;
export type FeedbackSort = (typeof FEEDBACK_SORTS)[number];

export const TITLE_MAX = 140;
export const BODY_MAX = 4000;

/** Per-person, per-day. The board is signed-in only, so this is not an abuse
 *  gate so much as a quality one - somebody filing forty items in an evening
 *  is not giving feedback, and every row lands in the same D1 that holds
 *  every user and session (the availability lesson from capture-email). */
export const MAX_POSTS_PER_USER_PER_DAY = 10;
/** Ceiling on the whole table, for the same reason capture-email has one. */
export const MAX_TOTAL_POSTS = 20_000;
export const POST_WINDOW_MS = 24 * 60 * 60 * 1000;

export type NewPostInput = { kind?: unknown; title?: unknown; body?: unknown };
export type ValidatedPost = { kind: FeedbackKind; title: string; body: string };
export type PostValidation =
  | { ok: true; post: ValidatedPost }
  | { ok: false; error: string };

export function validateNewPost(input: NewPostInput): PostValidation {
  const { kind, title, body } = input;
  if (typeof kind !== "string" || !(FEEDBACK_KINDS as readonly string[]).includes(kind)) {
    return { ok: false, error: `kind must be one of: ${FEEDBACK_KINDS.join(", ")}` };
  }
  if (typeof title !== "string") return { ok: false, error: "title is required" };
  const trimmedTitle = title.trim();
  if (!trimmedTitle) return { ok: false, error: "title is required" };
  if (trimmedTitle.length > TITLE_MAX) {
    return { ok: false, error: `title must be ${TITLE_MAX} characters or fewer` };
  }
  // A body is optional - a one-line "the copy button does nothing on Safari"
  // is a perfectly good bug report and should not be blocked on prose.
  const rawBody = body === undefined || body === null ? "" : body;
  if (typeof rawBody !== "string") return { ok: false, error: "body must be text" };
  const trimmedBody = rawBody.trim();
  if (trimmedBody.length > BODY_MAX) {
    return { ok: false, error: `body must be ${BODY_MAX} characters or fewer` };
  }
  return { ok: true, post: { kind: kind as FeedbackKind, title: trimmedTitle, body: trimmedBody } };
}

/**
 * What a vote click does, given how this person last voted on this post.
 *
 * Clicking the direction you already voted withdraws it - the same affordance
 * every board of this kind has, and the reason a withdrawn vote deletes its
 * row rather than storing 0: "have they voted" and "which way" stay one
 * question, and the unique index keeps meaning one ballot per person.
 */
export type VoteAction = { kind: "insert"; value: 1 | -1 } | { kind: "update"; value: 1 | -1 } | { kind: "delete" };

export function resolveVote(existing: 1 | -1 | null, clicked: 1 | -1): VoteAction {
  if (existing === null) return { kind: "insert", value: clicked };
  if (existing === clicked) return { kind: "delete" };
  return { kind: "update", value: clicked };
}

export function parseVoteValue(raw: unknown): 1 | -1 | null {
  if (raw === 1 || raw === "1" || raw === "up") return 1;
  if (raw === -1 || raw === "-1" || raw === "down") return -1;
  return null;
}

export function parseSort(raw: string | null | undefined): FeedbackSort {
  return (FEEDBACK_SORTS as readonly string[]).includes(raw ?? "") ? (raw as FeedbackSort) : "top";
}

export function parseKindFilter(raw: string | null | undefined): FeedbackKind | null {
  return (FEEDBACK_KINDS as readonly string[]).includes(raw ?? "") ? (raw as FeedbackKind) : null;
}

/**
 * The one host that has a board subdomain attached.
 *
 * feedback.stranded.page is a Workers custom domain, bound by hand. No such
 * record exists for any other host, so `feedback.` cannot be prefixed onto an
 * arbitrary hostname and be expected to resolve.
 */
export const BOARD_SUBDOMAIN_APP_HOST = "stranded.page";

/**
 * The feedback board's own URL.
 *
 * A subdomain, not a route, on production only (the deliberate choice - see
 * next.config.ts). Everywhere else - preview, localhost, a workers.dev URL -
 * the board is served inline at `/feedback` on the host you are already on.
 *
 * This used to derive the subdomain from whatever host it was handed, on the
 * reasoning that deriving beats configuring because the two cannot drift.
 * That was wrong in a way that only appeared once there was a second host:
 * `feedback.` prefixed onto preview.stranded.page produced
 * feedback.preview.stranded.page, which has no DNS record at all, so the nav
 * link on preview went to a dead hostname. Deriving a name is only safe when
 * something guarantees the name exists, and nothing did.
 *
 * The guard is now the positive case - exactly the host known to have the
 * subdomain - rather than a list of hosts known not to. A new environment
 * therefore lands on the working inline path by default instead of on a
 * hostname nobody created.
 */
export type BoardLinkOptions = {
  /** Opens the composer on this kind - how "Request a connection" becomes a
   *  post without a second form existing anywhere. */
  kind?: FeedbackKind;
  /** The in-app path the visitor came from, so "Back to app" can return them
   *  to it. Validated by safeNext, so a hostile value is dropped rather than
   *  carried; see backToAppUrl. */
  from?: string;
};

/** The query the board reads back off its own URL. Built here rather than at
 *  each call site so the parameter names exist in exactly one place, and
 *  URLSearchParams does the encoding - `from` can legitimately contain a
 *  query of its own (/agents/x?tab=tools). */
function boardQuery(options?: BoardLinkOptions): string {
  const params = new URLSearchParams();
  if (options?.kind) params.set("kind", options.kind);
  const from = safeNext(options?.from ?? null);
  if (from) params.set("from", from);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function feedbackUrl(baseUrl: string, options?: BoardLinkOptions): string {
  const query = boardQuery(options);
  let hostname: string;
  try {
    hostname = new URL(baseUrl).hostname;
  } catch {
    return `/feedback${query}`;
  }
  if (hostname !== BOARD_SUBDOMAIN_APP_HOST) {
    return `/feedback${query}`;
  }
  const url = new URL(baseUrl);
  url.hostname = `feedback.${url.hostname}`;
  url.pathname = "/";
  url.search = "";
  return `${url.toString().replace(/[/]+$/, "")}${query}`;
}

/**
 * Where the board's "Back to app" goes.
 *
 * The default used to be the app's bare origin, which on production is the
 * marketing landing page - so leaving the board dropped a signed-in person
 * onto a page that greets them with "Log in / Sign up". It read as having
 * been logged out, and there was no way back to where they had been.
 *
 * Two changes: the link carries `?from=` (set by whatever opened the board),
 * and the fallback when it doesn't is /org - the same destination login
 * already sends people to, which itself forwards on to team creation when
 * there is no team. Never "/" - that is the marketing site, and nobody
 * clicking "Back to app" is asking for it.
 *
 * `from` arrives from the query string of a page that may be on a different
 * origin than the app, so it goes through safeNext (the same rule login's
 * `?next=` uses) before being resolved against the app's URL. An absolute or
 * protocol-relative value is rejected outright rather than sanitised, so this
 * cannot be turned into an open redirect off the board.
 */
export const APP_FALLBACK_PATH = "/org";

export function backToAppUrl(appUrl: string, from: string | null | undefined): string {
  const path = safeNext(from ?? null) ?? APP_FALLBACK_PATH;
  if (!appUrl) return path;
  try {
    return new URL(path, appUrl).toString();
  } catch {
    return path;
  }
}
