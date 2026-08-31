/**
 * The feedback board's rules, kept out of the route handlers.
 *
 * Same shape and the same reason as safe-next.ts and mcp-team.ts: this repo's
 * vitest has no @cloudflare/vitest-pool-workers, so a function that takes
 * values and returns a decision is the only part of a route that can actually
 * be tested. What lives here is everything that is a rule; what stays in the
 * route is the D1 access.
 */
export const FEEDBACK_KINDS = ["bug", "feature"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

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
 * The feedback board's own URL.
 *
 * A subdomain, not a route (the deliberate choice - see src/proxy.ts).
 * Derived from the app's base URL rather than configured separately so the
 * two can't drift, and so local dev keeps working: there is no
 * `feedback.localhost` worth wiring, so on a host with no registrable domain
 * this falls back to the in-app path the middleware also serves. That
 * fallback is what makes the board reachable from `next dev` at all.
 */
export function feedbackUrl(baseUrl: string): string {
  let host: string;
  try {
    host = new URL(baseUrl).host;
  } catch {
    return "/feedback";
  }
  const hostname = host.split(":")[0];
  if (hostname === "localhost" || hostname === "127.0.0.1" || !hostname.includes(".")) {
    return "/feedback";
  }
  const url = new URL(baseUrl);
  url.hostname = `feedback.${url.hostname}`;
  url.pathname = "/";
  url.search = "";
  return url.toString().replace(/[/]+$/, "");
}

/** True for a request that arrived on the feedback subdomain. Used by the
 *  middleware; a bare host comparison rather than a regex because the only
 *  thing that matters is the first label. */
export function isFeedbackHost(host: string | null | undefined): boolean {
  if (!host) return false;
  return host.split(":")[0].toLowerCase().startsWith("feedback.");
}
