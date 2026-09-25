// Product analytics -> PostHog.
//
// DUPLICATED ON PURPOSE. An identical copy lives in the other Worker
// (apps/web/src/lib/analytics.ts <-> apps/agent/src/analytics.ts). The two
// Workers deliberately share no code (CLAUDE.md), and the alternative -
// adding a `packages/*` workspace so one module can be imported by both -
// changes the repo's shape for ~150 lines. Both copies carry the same tests,
// so neither can rot silently: if you change one, change the other and run
// both suites.
//
// Spoken over the raw HTTP capture API rather than `posthog-node`. That is
// not laziness: `posthog-node` is a Node client with a background flush timer
// and process-lifetime batching, and a Worker isolate has neither a process
// nor a reliable "later" - it is frozen between requests. One fetch per
// event, handed to `waitUntil`, is the shape that matches the runtime.
//
// WHAT MAY NEVER GO IN AN EVENT. No message text, no tool arguments, no tool
// results, no memory contents, no email addresses, no team or agent *display*
// names. An agent's SLUG is allowed (25 Sep 2026): it is the public URL of a
// listed agent, and without it no chart can say which agent is doing well. The KB's rule that `storeMessages`/`storeTools` default off
// ("third-party PII in traces") is not a setting on one library - it is the
// standing position, and PostHog is another third party. Everything here is a
// dimension (a count, a duration, an enum, an opaque id), never a payload.
// `sanitizeProperties` below enforces that mechanically rather than leaving
// it to whoever adds the next call site.

export const POSTHOG_DEFAULT_HOST = "https://us.i.posthog.com";

/**
 * The longest a string property may be before it is dropped as content.
 *
 * Dropped, not truncated: the first 120 characters of somebody's chat message
 * is still somebody's chat message. Every legitimate dimension here is an id,
 * an enum, a tool name or a model name, all far shorter than this.
 */
export const MAX_PROPERTY_LENGTH = 120;

/** Longest list accepted for an array property (e.g. advertised tool names). */
export const MAX_PROPERTY_ARRAY_LENGTH = 50;

export type AnalyticsProperties = Record<string, unknown>;

export type CaptureInput = {
  /** Event name. PostHog's own `$mcp_*` names are used verbatim where they
   *  exist, so their MCP analytics product works without a translation layer;
   *  everything else is snake_case and unprefixed. */
  event: string;
  /** better-auth `userId`, or a stable synthetic id for an unattributed
   *  actor. Never an email address - PostHog resolves people by distinct id,
   *  and putting an address here would publish the whole user list. */
  distinctId: string;
  /** The better-auth organization id (== our teamId). Sent as a PostHog
   *  *group*, not just a property: a team is the thing that adopts, expands
   *  and churns for a product sold to teams, so retention has to be readable
   *  per team and not only per person. */
  teamId?: string;
  /** The agent's slug. With `teamId`, puts the event in the `agent` group
   *  too, so every agent is its own row in PostHog (keyed by agentGroupKey). */
  agentName?: string;
  properties?: AnalyticsProperties;
};

/**
 * Why a send failed, as a code safe to send: the error's `code` when it looks
 * like one, else its class name. Never the message - a mail error's message
 * can quote the address it was sent to.
 */
export function emailErrorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && /^[A-Za-z0-9_.-]{1,60}$/.test(code)) return code;
  return error instanceof Error ? error.name : "unknown";
}

export type GroupRef = { type: "team" | "agent"; key: string };

/** One agent across the whole platform: two teams may both run a `triage`. */
export function agentGroupKey(teamId: string, agentName: string): string {
  return `${teamId}:${agentName}`;
}

type SanitizedValue = string | number | boolean | string[];

/**
 * Reduce arbitrary properties to the subset that is safe and useful to send.
 *
 * Keeps: booleans, finite numbers, short strings, and short arrays of short
 * strings. Drops: everything else - long strings (content), objects and
 * nested arrays (structured payloads), null/undefined (noise), NaN/Infinity
 * (JSON-hostile).
 *
 * An allowlist by *shape* rather than by key, deliberately. A key allowlist
 * has to be edited every time an event gains a dimension, and the edit that
 * gets skipped is the one that would have caught the leak.
 */
export function sanitizeProperties(
  props: AnalyticsProperties | undefined,
): Record<string, SanitizedValue> {
  const out: Record<string, SanitizedValue> = {};
  if (!props) return out;
  for (const [key, value] of Object.entries(props)) {
    if (typeof value === "boolean") {
      out[key] = value;
    } else if (typeof value === "number") {
      if (Number.isFinite(value)) out[key] = value;
    } else if (typeof value === "string") {
      if (value.length > 0 && value.length <= MAX_PROPERTY_LENGTH) out[key] = value;
    } else if (Array.isArray(value)) {
      if (
        value.length <= MAX_PROPERTY_ARRAY_LENGTH &&
        value.every((v) => typeof v === "string" && v.length <= MAX_PROPERTY_LENGTH)
      ) {
        out[key] = value as string[];
      }
    }
  }
  return out;
}

/**
 * The JSON body for PostHog's single-event capture endpoint.
 *
 * `$groups` is what makes a team a first-class analysis unit (group type
 * `team`). `$lib` identifies which Worker sent it, so a surprising number can
 * be traced to a code path rather than guessed at.
 */
export function buildCaptureBody(
  apiKey: string,
  lib: string,
  environment: string,
  input: CaptureInput,
  timestampIso: string,
): string {
  const properties: Record<string, unknown> = {
    ...sanitizeProperties(input.properties),
    $lib: lib,
    // Which deployment this came from. Both environments report into ONE
    // PostHog project on purpose - splitting them would sever preview
    // activity from the person and group records built in production - so
    // this is the property that keeps them apart. Without it preview traffic
    // silently inflates every production number, and `$lib` cannot stand in:
    // it is a fixed string per Worker, identical in both.
    //
    // Stamped last so a caller cannot overwrite it from `properties`.
    environment,
  };
  if (input.teamId) {
    properties.$groups = input.agentName
      ? { team: input.teamId, agent: agentGroupKey(input.teamId, input.agentName) }
      : { team: input.teamId };
  }
  if (input.agentName && input.agentName.length <= MAX_PROPERTY_LENGTH) properties.agent = input.agentName;
  return JSON.stringify({
    api_key: apiKey,
    event: input.event,
    distinct_id: input.distinctId,
    properties,
    timestamp: timestampIso,
  });
}

/**
 * Set properties on a team or an agent (PostHog group) without attaching
 * them to a person. Used at the few moments a team's shape actually changes - created,
 * a member added, an agent created - so cohorts like "teams with more than
 * one agent" are answerable without a join across every event.
 */
export function buildGroupIdentifyBody(
  apiKey: string,
  lib: string,
  environment: string,
  distinctId: string,
  group: GroupRef,
  groupProperties: AnalyticsProperties,
  timestampIso: string,
): string {
  return JSON.stringify({
    api_key: apiKey,
    event: "$groupidentify",
    distinct_id: distinctId,
    properties: {
      $group_type: group.type,
      $group_key: group.key,
      // Set ON the group, so a team created in preview can be excluded from
      // a team-level cohort without needing to join back to its events.
      $group_set: { ...sanitizeProperties(groupProperties), environment },
      $lib: lib,
      environment,
    },
    timestamp: timestampIso,
  });
}

export type AnalyticsEnv = {
  POSTHOG_API_KEY?: string;
  POSTHOG_HOST?: string;
  /** "production" | "preview" (wrangler.jsonc). Stamped on every event - see
   *  buildCaptureBody. Falls back to UNKNOWN_ENVIRONMENT rather than to
   *  "production": an unlabelled deploy showing up as production is how
   *  preview data quietly becomes production data. */
  ENVIRONMENT?: string;
};

export const UNKNOWN_ENVIRONMENT = "unknown";

export function environmentOf(env: AnalyticsEnv): string {
  return env.ENVIRONMENT && env.ENVIRONMENT.length > 0 ? env.ENVIRONMENT : UNKNOWN_ENVIRONMENT;
}

/**
 * Whether analytics is switched on at all.
 *
 * Absent key means silence - no fetch, no warning, no throw. That is the
 * default in local dev and in anyone's checkout, and it has to cost nothing
 * and say nothing rather than logging a line per event.
 */
export function analyticsEnabled(env: AnalyticsEnv): boolean {
  return typeof env.POSTHOG_API_KEY === "string" && env.POSTHOG_API_KEY.length > 0;
}

/**
 * Fire one event. Never throws, never rejects.
 *
 * Callers hand this to `waitUntil` rather than awaiting it: an analytics
 * write must not add latency to a chat turn or an MCP tool call, and must not
 * be able to fail one. A dropped event is an acceptable loss; a failed user
 * request because a third party was slow is not.
 */
export async function capture(
  env: AnalyticsEnv,
  lib: string,
  input: CaptureInput,
): Promise<void> {
  if (!analyticsEnabled(env)) return;
  const host = env.POSTHOG_HOST || POSTHOG_DEFAULT_HOST;
  try {
    await fetch(`${host}/i/v0/e/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: buildCaptureBody(
        env.POSTHOG_API_KEY as string,
        lib,
        environmentOf(env),
        input,
        new Date().toISOString(),
      ),
    });
  } catch {
    // Swallowed by design - see this function's own contract above.
  }
}

/** As `capture`, for group properties. Same never-throws contract. */
export async function captureGroup(
  env: AnalyticsEnv,
  lib: string,
  distinctId: string,
  group: GroupRef,
  groupProperties: AnalyticsProperties,
): Promise<void> {
  if (!analyticsEnabled(env)) return;
  const host = env.POSTHOG_HOST || POSTHOG_DEFAULT_HOST;
  try {
    await fetch(`${host}/i/v0/e/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: buildGroupIdentifyBody(
        env.POSTHOG_API_KEY as string,
        lib,
        environmentOf(env),
        distinctId,
        group,
        groupProperties,
        new Date().toISOString(),
      ),
    });
  } catch {
    // Swallowed by design.
  }
}
