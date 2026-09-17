import type { SqlTaggedTemplate } from "./team-agents";

// The activity_log query/filter logic, extracted from team.ts for the same
// reason team-agents.ts is its own module: this repo's vitest setup has no
// @cloudflare/vitest-pool-workers, so anything worth unit-testing has to be
// decoupled from a real Durable Object and exercised against a real
// embedded SQLite (node:sqlite) instead, through the same
// SqlTaggedTemplate seam team-agents.ts already established. TeamDO
// (team.ts) still owns the `CREATE TABLE`/index DDL itself, matching that
// module's split.

export interface ActivityCursor {
  createdAt: string;
  id: string;
}

/**
 * One row of the activity log as it leaves this module.
 *
 * NOTE WHAT IS NOT HERE: `user_text` and `assistant_text`. Those columns
 * still exist on the table and are still written by the system/config call
 * sites, but a CONVERSATION TURN's text no longer leaves the Durable Object
 * at all (15 Sep 2026).
 *
 * WHY. `activity_log` is team-scoped and the builder's Activity page renders
 * it, so once agents had customers, the page was showing a builder the full
 * text of every message their customers had sent and every reply the agent
 * had given. The attribution was already anonymised - an end-user turn is
 * logged against the constant `end_user`, never an id - but anonymising WHO
 * said it while printing WHAT they said is not privacy, and the privacy
 * policy's promise about end-user data was not true while this was.
 *
 * `detail` replaces the pair with the operator-authored half only: the
 * one-line log lines the system/config writers produce ("model changed",
 * "Deleted 12 messages older than 7 days"). A conversation turn's detail is
 * always the empty string, by kind, not by trusting a caller to pass "".
 */
export interface ActivityRow {
  id: string;
  kind: string;
  task_name: string | null;
  agent_name: string;
  run_id: string;
  triggered_by: string;
  /** Operator-authored log line. Always "" for a conversation turn. */
  detail: string;
  status: string;
  created_at: string;
}

/** The raw table shape, internal to this module. */
interface ActivityDbRow extends Omit<ActivityRow, "detail"> {
  user_text: string;
  assistant_text: string;
}

/**
 * The kinds whose rows describe a model turn, and therefore carry somebody's
 * words rather than ours.
 *
 * A DENYLIST WOULD BE THE WRONG SHAPE HERE. `activityDetail` below allows
 * text only for the kinds on this list's complement, so a new kind added
 * later is silent by default and someone has to opt it in deliberately. The
 * reverse - listing the turn kinds to suppress - means the next trigger type
 * someone adds leaks its transcript until a reviewer notices.
 */
const LOG_LINE_KINDS = new Set(["system", "config"]);

/**
 * What a row is allowed to say, given its kind.
 *
 * Pure and exported so the rule is testable directly: the property that
 * matters ("a chat row can never carry text, whatever is in the columns") is
 * not something a rendering test would catch.
 */
export function activityDetail(
  kind: string,
  userText: string | null,
  assistantText: string | null,
): string {
  if (!LOG_LINE_KINDS.has(kind)) return "";
  return [userText, assistantText]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(" - ");
}

export interface ActivityQueryInput {
  // Mirrors the write-side union on team.ts's logActivity - the Activity
  // page's Type filter can only isolate a kind that exists in both.
  kind?: "chat" | "scheduled" | "system" | "config" | "webhook" | "email" | "slack" | null;
  status?: "completed" | "error" | null;
  agentName?: string | null;
  triggeredBy?: string | null;
  /**
   * Free-text filter over the row's own labels - task name and agent name.
   *
   * IT NO LONGER SEARCHES MESSAGE TEXT, AND THAT IS A SECURITY FIX, NOT A
   * FEATURE REMOVAL (15 Sep 2026). Hiding a customer's messages from the
   * response while still matching a LIKE against them leaves a working
   * oracle: a builder who can ask "does any row contain 'password'" and see
   * the result count can recover the text a character at a time. Redaction
   * and search have to be removed together or neither is real.
   */
  q?: string | null;
  /** "YYYY-MM-DD", inclusive on both ends - matches an <input type="date">
   *  and expanded to that UTC day's bounds below. A full
   *  "YYYY-MM-DD HH:MM:SS" is also accepted and used as-is, which is how the
   *  browser sends a bound it worked out against the viewer's own midnight
   *  rather than Greenwich's. */
  sinceDay?: string | null;
  untilDay?: string | null;
  cursor?: ActivityCursor | null;
  limit?: number | null;
}

export interface ActivityPage {
  entries: ActivityRow[];
  nextCursor: ActivityCursor | null;
}

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

// activity_log.created_at is SQLite's `datetime('now')` - UTC
// "YYYY-MM-DD HH:MM:SS", no timezone suffix, one-second resolution. A day
// filter arrives as a bare "YYYY-MM-DD" and has to be expanded to that
// day's full UTC bounds before it's comparable - a plain string comparison
// of "2026-08-20" against "2026-08-20 14:03:11" would exclude every row on
// the boundary day (the stored value only shares a prefix, it isn't
// less-than the filter string).
//
// A BOUND MAY ALSO ARRIVE ALREADY EXPANDED (18 Sep 2026), and then it is used
// verbatim. A calendar day is a LOCAL thing: the date picker in the builder's
// browser means the day they are living in, and expanding it here can only
// ever produce a UTC day, which for a builder in Bengaluru begins at 05:30
// and quietly includes five and a half hours of the previous evening. The
// browser is the only side that knows the offset, so it now sends the bounds
// it computed against its own midnight. The bare-day form stays supported
// rather than being replaced - it is the documented shape of this parameter,
// the MCP `get_activity` tool still sends one, and a filter is not worth
// breaking an API over.
function startOfDay(day: string): string {
  return day.includes(" ") ? day : `${day} 00:00:00`;
}
function endOfDay(day: string): string {
  return day.includes(" ") ? day : `${day} 23:59:59`;
}

// Escapes SQL LIKE wildcards in free-text search input so a literal "%" or
// "_" a user types filters instead of matching everything - paired with
// `ESCAPE '\'` on every LIKE clause below.
function likeEscape(q: string): string {
  return q.replace(/[\\%_]/g, (c) => "\\" + c);
}

// One static template, every clause always present and guarded by
// "column IS NULL OR ..." rather than dynamically assembled WHERE text -
// SqlTaggedTemplate (like the real Cloudflare Agents SDK `this.sql` it
// stands in for) only accepts a genuine tagged-template call, so there's no
// fragment-composition escape hatch a query builder would give. Pagination
// is keyset (cursor on created_at+id), not OFFSET, so a page fetched while
// new rows are still being inserted never skips or repeats a row - a null
// cursor matches everything, a real one excludes anything not strictly
// older than it in (created_at, id) order. `id` (a UUID, see team.ts's
// logActivity) is only ever used as a stable tiebreaker here, not for its
// value - created_at's one-second resolution means a burst of activity can
// share a timestamp, and without a secondary sort key that would make
// keyset pagination lose or repeat rows within the same second.
export function listActivity(sql: SqlTaggedTemplate, input: ActivityQueryInput): ActivityPage {
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
  const kind = input.kind ?? null;
  const status = input.status ?? null;
  const agentName = input.agentName?.trim() || null;
  const triggeredBy = input.triggeredBy?.trim() || null;
  const q = input.q?.trim();
  const likePattern = q ? `%${likeEscape(q)}%` : null;
  const since = input.sinceDay ? startOfDay(input.sinceDay) : null;
  const until = input.untilDay ? endOfDay(input.untilDay) : null;
  const cursorCreatedAt = input.cursor?.createdAt ?? null;
  const cursorId = input.cursor?.id ?? null;

  const rows = sql<ActivityDbRow>`
    SELECT id, kind, task_name, agent_name, run_id, triggered_by, user_text, assistant_text, status, created_at
    FROM activity_log
    WHERE (${kind} IS NULL OR kind = ${kind})
      AND (${status} IS NULL OR status = ${status})
      AND (${agentName} IS NULL OR agent_name = ${agentName})
      AND (${triggeredBy} IS NULL OR triggered_by = ${triggeredBy})
      AND (${since} IS NULL OR created_at >= ${since})
      AND (${until} IS NULL OR created_at <= ${until})
      AND (
        ${likePattern} IS NULL
        OR task_name LIKE ${likePattern} ESCAPE '\\'
        OR agent_name LIKE ${likePattern} ESCAPE '\\'
      )
      AND (
        ${cursorCreatedAt} IS NULL
        OR created_at < ${cursorCreatedAt}
        OR (created_at = ${cursorCreatedAt} AND id < ${cursorId})
      )
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit + 1}
  `;

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  // Projected HERE rather than at the route or in the browser, so there is
  // exactly one place a conversation turn's text can be dropped and no way
  // for a second caller of this function to forget.
  const entries: ActivityRow[] = page.map(({ user_text, assistant_text, ...row }) => ({
    ...row,
    detail: activityDetail(row.kind, user_text, assistant_text),
  }));
  return {
    entries,
    nextCursor: hasMore && last ? { createdAt: last.created_at, id: last.id } : null,
  };
}

export interface ActivityFacets {
  agents: string[];
  actors: string[];
}

// Unfiltered distinct values over the whole retained window, computed once
// per page load rather than recomputed against the caller's other active
// filters - predictable filter-dropdown contents (the option list doesn't
// shrink as someone filters) rather than the Amazon-style "facets narrow
// with your other picks" behavior, which this single small feed doesn't
// need.
export function getActivityFacets(sql: SqlTaggedTemplate): ActivityFacets {
  const agents = sql<{ agent_name: string }>`
    SELECT DISTINCT agent_name FROM activity_log ORDER BY agent_name ASC
  `;
  const actors = sql<{ triggered_by: string }>`
    SELECT DISTINCT triggered_by FROM activity_log ORDER BY triggered_by ASC
  `;
  return {
    agents: agents.map((a) => a.agent_name),
    actors: actors.map((a) => a.triggered_by),
  };
}
