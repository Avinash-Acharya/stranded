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

export interface ActivityRow {
  id: string;
  kind: string;
  task_name: string | null;
  agent_name: string;
  run_id: string;
  triggered_by: string;
  user_text: string;
  assistant_text: string;
  status: string;
  created_at: string;
}

export interface ActivityQueryInput {
  // Mirrors the write-side union on team.ts's logActivity - the Activity
  // page's Type filter can only isolate a kind that exists in both.
  kind?: "chat" | "scheduled" | "system" | "config" | "webhook" | "email" | "slack" | null;
  status?: "completed" | "error" | null;
  agentName?: string | null;
  triggeredBy?: string | null;
  q?: string | null;
  // "YYYY-MM-DD", inclusive on both ends - matches an <input type="date">.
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
function startOfDay(day: string): string {
  return `${day} 00:00:00`;
}
function endOfDay(day: string): string {
  return `${day} 23:59:59`;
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

  const rows = sql<ActivityRow>`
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
        OR user_text LIKE ${likePattern} ESCAPE '\\'
        OR assistant_text LIKE ${likePattern} ESCAPE '\\'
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
  const entries = hasMore ? rows.slice(0, limit) : rows;
  const last = entries[entries.length - 1];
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
