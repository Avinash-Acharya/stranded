import type { SqlTaggedTemplate } from "./team-agents";

// Run-outcome logging (build order item 4, pivot doc §8/§11: "ratings and
// stage-3 routing are computed from success/failure, latency and cost - a
// run that happened before the table existed is gone"). Same DDL-in-team.ts
// / query-logic-here split as activity-log.ts, for the same reason: this
// repo's vitest setup has no @cloudflare/vitest-pool-workers, so anything
// worth unit-testing has to be decoupled from a real Durable Object and
// exercised against a real embedded SQLite (node:sqlite) instead.
//
// Deliberately a second table, not a repurposed activity_log, even though
// both are written from the same onChatResponse call for the same turn:
// activity_log is bounded by ACTIVITY_RETENTION_DAYS (team.ts) - a 30-day
// customer-facing feed, correctly scoped to stay that way (see
// pruneActivityLog's own comment). run_outcomes is the marketplace-ranking
// input and is never pruned - a rating computed from a run is meant to
// outlive that run by months. Unbounded growth (§9b.5's usual concern) is
// accepted here on purpose rather than half-built with a retention knob
// nothing would read yet; revisit with a rollup/aggregation strategy once
// real traffic exists to size one against.
//
// "Cost" is deliberately NOT computed here, only token counts. BYOK means
// five providers plus arbitrary custom endpoints, each with their own (and
// frequently changing) per-token pricing - inventing a price table now is
// exactly the trap this repo has already been burned by once ("hardcoded
// competitor pricing went stale inside three weeks", landing-page copy
// rules above). Token counts are the honest, durable primitive; a dollar
// figure is a maintained price table away, not built this pass.

export interface RunOutcomeEntry {
  agentName: string;
  // The end-user auth instance that ran this turn, or null for the
  // builder's own owner instance - same nullability as agent_instances'
  // end_user_id, and the join key a future per-end-user usage read uses.
  endUserId: string | null;
  kind: string;
  status: "completed" | "error" | "aborted";
  runId: string;
  durationMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export interface RunOutcomeRow {
  id: string;
  agent_name: string;
  end_user_id: string | null;
  kind: string;
  status: string;
  run_id: string;
  duration_ms: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  created_at: string;
}

export function recordRunOutcome(sql: SqlTaggedTemplate, entry: RunOutcomeEntry): void {
  sql`
    INSERT INTO run_outcomes
      (id, agent_name, end_user_id, kind, status, run_id, duration_ms, input_tokens, output_tokens, total_tokens)
    VALUES
      (${crypto.randomUUID()}, ${entry.agentName}, ${entry.endUserId}, ${entry.kind}, ${entry.status},
       ${entry.runId}, ${entry.durationMs}, ${entry.inputTokens}, ${entry.outputTokens}, ${entry.totalTokens})
  `;
}

export interface UsageQueryInput {
  agentName: string;
  /** Defaults to 7 - "last 7 days" is the one window both the analytics
   *  panel and Pickaxe's own per-agent panel (the thing worth borrowing,
   *  pivot doc §4) show. */
  sinceDays?: number | null;
  /** Narrows to one end user's own usage - the read the pivot doc's BYOP
   *  obligation actually asks for ("a usage read API... keyed by end-user
   *  ID"). Omitted means the whole agent's usage, which is what the
   *  analytics panel wants. */
  endUserId?: string | null;
}

export interface UsageSummary {
  runCount: number;
  completedCount: number;
  errorCount: number;
  abortedCount: number;
  distinctEndUsers: number;
  totalTokens: number;
  avgDurationMs: number | null;
}

// Rows are pulled into JS and aggregated there rather than with SQL
// aggregate functions - simpler to test and reason about, and correct at
// today's volume (at most a few hundred rows per agent per week before
// end-user traffic is real). Revisit with real SQL aggregates once a team's
// weekly row count makes pulling every row expensive.
export function getUsageSummary(sql: SqlTaggedTemplate, input: UsageQueryInput): UsageSummary {
  const sinceDays = Math.max(1, Math.trunc(input.sinceDays ?? 7));
  const cutoffModifier = "-" + sinceDays + " days";
  const endUserId = input.endUserId ?? null;

  const rows = sql<{
    status: string;
    end_user_id: string | null;
    duration_ms: number | null;
    total_tokens: number | null;
  }>`
    SELECT status, end_user_id, duration_ms, total_tokens
    FROM run_outcomes
    WHERE agent_name = ${input.agentName}
      AND created_at >= datetime('now', ${cutoffModifier})
      AND (${endUserId} IS NULL OR end_user_id = ${endUserId})
  `;

  const distinctEndUsers = new Set(
    rows.map((r) => r.end_user_id).filter((id): id is string => id !== null),
  ).size;
  const totalTokens = rows.reduce((sum, r) => sum + (r.total_tokens ?? 0), 0);
  const durations = rows.map((r) => r.duration_ms).filter((d): d is number => d !== null);
  const avgDurationMs =
    durations.length > 0
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : null;

  return {
    runCount: rows.length,
    completedCount: rows.filter((r) => r.status === "completed").length,
    errorCount: rows.filter((r) => r.status === "error").length,
    abortedCount: rows.filter((r) => r.status === "aborted").length,
    distinctEndUsers,
    totalTokens,
    avgDurationMs,
  };
}

/**
 * The same window as `getUsageSummary`, for every agent at once.
 *
 * WHY THIS EXISTS RATHER THAN N CALLS. The agents list wants "who is actually
 * using this" beside each agent, and asking per-agent means one round trip per
 * agent from the browser, through web, into this Durable Object - five
 * sequential hops to render one page, all reading the same table. One grouped
 * read is the same rows, once.
 *
 * Returns only the two numbers a list row can show. The full summary stays the
 * per-agent call's job: a list that returns everything invites a list that
 * renders everything, which is how a summary panel ends up duplicated into a
 * table cell.
 */
export interface AgentUsageBrief {
  runCount: number;
  distinctEndUsers: number;
}

/**
 * One row per agent this end user has actually run, for the per-customer
 * dashboard (15 Sep 2026).
 *
 * THE MIRROR OF `getUsageByAgent`, AND FOR THE SAME REASON: the dashboard
 * lists every agent this person uses and wants "how much" and "how recently"
 * beside each one. Asking per agent would be one round trip per agent, from
 * the browser, through `web`, into this Durable Object - all reading the same
 * table. One grouped read is the same rows, once.
 *
 * Scoped to ONE end user and never optional. `endUserId` is the whole tenant
 * boundary here - `run_outcomes` holds every customer's runs for this team in
 * one table, so a query that forgot it would hand one customer another's
 * usage. There is deliberately no "all end users" mode on this function; that
 * read already exists and is the builder's (`getUsageSummary`).
 *
 * All-time rather than windowed, unlike the builder's panel. A customer with
 * four agents wants "you have run this 12 times, most recently on Tuesday",
 * and a 7-day window answers "0" for an agent they use monthly - which reads
 * as broken rather than as quiet. Bounded by one person's own usage, not by
 * the team's.
 */
export interface EndUserAgentBrief {
  agentName: string;
  runCount: number;
  errorCount: number;
  /** SQLite `datetime()` string, as stored - formatting is the UI's job. */
  lastRunAt: string | null;
}

export function getEndUserAgentBriefs(
  sql: SqlTaggedTemplate,
  input: { endUserId: string },
): EndUserAgentBrief[] {
  const rows = sql<{ agent_name: string; status: string; created_at: string }>`
    SELECT agent_name, status, created_at
    FROM run_outcomes
    WHERE end_user_id = ${input.endUserId}
  `;
  const byAgent = new Map<string, EndUserAgentBrief>();
  for (const row of rows) {
    let entry = byAgent.get(row.agent_name);
    if (!entry) {
      entry = { agentName: row.agent_name, runCount: 0, errorCount: 0, lastRunAt: null };
      byAgent.set(row.agent_name, entry);
    }
    entry.runCount += 1;
    if (row.status === "error") entry.errorCount += 1;
    // String compare is correct for SQLite's `YYYY-MM-DD HH:MM:SS` - fixed
    // width, zero padded, already UTC. Parsing every row into a Date to
    // compare them would be the same answer at more cost.
    if (entry.lastRunAt === null || row.created_at > entry.lastRunAt) {
      entry.lastRunAt = row.created_at;
    }
  }
  return [...byAgent.values()].sort((a, b) => (b.lastRunAt ?? "").localeCompare(a.lastRunAt ?? ""));
}

/**
 * This end user's own recent runs, newest first - the "what has it been doing
 * for me" feed on their dashboard.
 *
 * Deliberately NOT the activity log. `activity_log` carries the actual text of
 * a turn (`userText`/`assistantText`) and is the builder's operational feed;
 * showing a customer a filtered view of it would mean filtering a table whose
 * rows were never scoped per end user in the first place, and one missed
 * predicate there leaks another customer's conversation. `run_outcomes` has
 * an `end_user_id` column, no content at all, and is the table a customer's
 * own record was always supposed to come from.
 */
export function listEndUserRuns(
  sql: SqlTaggedTemplate,
  input: { endUserId: string; agentName?: string | null; limit?: number | null },
): RunOutcomeRow[] {
  const limit = Math.min(100, Math.max(1, Math.trunc(input.limit ?? 20)));
  const agentName = input.agentName ?? null;
  return sql<RunOutcomeRow>`
    SELECT * FROM run_outcomes
    WHERE end_user_id = ${input.endUserId}
      AND (${agentName} IS NULL OR agent_name = ${agentName})
    ORDER BY created_at DESC
    LIMIT ${limit}
  `;
}

export function getUsageByAgent(
  sql: SqlTaggedTemplate,
  input: { sinceDays?: number | null } = {},
): Record<string, AgentUsageBrief> {
  const sinceDays = Math.max(1, Math.trunc(input.sinceDays ?? 7));
  const rows = sql<{ agent_name: string; end_user_id: string | null }>`
    SELECT agent_name, end_user_id
    FROM run_outcomes
    WHERE created_at >= datetime('now', ${"-" + sinceDays + " days"})
  `;

  const byAgent: Record<string, { runCount: number; users: Set<string> }> = {};
  for (const row of rows) {
    const entry = (byAgent[row.agent_name] ??= { runCount: 0, users: new Set() });
    entry.runCount += 1;
    if (row.end_user_id !== null) entry.users.add(row.end_user_id);
  }

  return Object.fromEntries(
    Object.entries(byAgent).map(([name, entry]) => [
      name,
      { runCount: entry.runCount, distinctEndUsers: entry.users.size },
    ]),
  );
}
