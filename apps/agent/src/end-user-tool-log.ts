import type { SqlTaggedTemplate } from "./team-agents";

/**
 * WHAT AN AGENT DID TO A CUSTOMER'S ACCOUNTS, shown to that customer
 * (21 Sep 2026). The trust doc's §5 control number two.
 *
 * WHY DISCLOSURE WAS NOT ENOUGH ON ITS OWN. The listing publishes what an
 * agent was told to do and what it can reach; neither says what it actually
 * did. A clean published prompt pointing at a connection the customer
 * approved still reads their mailbox every morning, and until this table
 * there was no surface anywhere in the product where the person whose mailbox
 * it was could see that happening. `run_outcomes` says a run happened, how
 * long it took and what it cost - never what it touched.
 *
 * THE CUSTOMER'S OWN ROWS, AND ONLY THOSE. Every row carries the
 * `end_user_id` the turn ran as, and the only route that reads them scopes on
 * the caller's own id. A builder does not get a different view of this table:
 * their own instances' calls are already on `/activity`, which is theirs, and
 * pointing a builder-facing surface at rows keyed by customer is how the
 * privacy page's "never which person did what" promise would quietly become
 * false.
 *
 * NO ARGUMENTS, NO RESULTS, EVER. The tool NAME and whether it worked, and
 * nothing else. Arguments are the customer's own content - a search term, a
 * message id, an email address - and this table is read over a route and
 * rendered in a browser; storing them would recreate, in a new place, exactly
 * the leak `activity_log` had to be emptied of. The name answers the question
 * that matters ("it read my mail") without carrying what was read.
 *
 * WRITTEN ON THE HOT PATH, so it is one INSERT into a local Durable Object
 * SQLite table and nothing else. Pruned on READ rather than on write, because
 * a customer opening their own history is a rare event and a tool call is
 * not.
 */

/** How long a customer can look back. Long enough to notice a pattern, short
 *  enough that the table stays small without anybody tending it. */
export const TOOL_LOG_RETENTION_DAYS = 30;

export interface ToolCallRow {
  id: string;
  agent_name: string;
  tool_name: string;
  ok: number;
  at: number;
}

export interface ToolCallEntry {
  id: string;
  agentName: string;
  toolName: string;
  ok: boolean;
  at: string;
}

/**
 * Write one call.
 *
 * NOTHING HERE MAY THROW into the turn. The caller wraps it, and a logging
 * failure that killed a customer's reply would be a far worse bug than the
 * silence it replaces - the same rule `recordToolFailure` already states.
 */
export function recordEndUserToolCall(
  sql: SqlTaggedTemplate,
  params: { endUserId: string; agentName: string; toolName: string; ok: boolean },
  now = Date.now(),
): void {
  sql`
    INSERT INTO end_user_tool_call (id, end_user_id, agent_name, tool_name, ok, at)
    VALUES (
      ${crypto.randomUUID()}, ${params.endUserId}, ${params.agentName},
      ${params.toolName}, ${params.ok ? 1 : 0}, ${now}
    )
  `;
}

/** Rows to what a page renders. Pure, so the shaping is testable without a
 *  Durable Object - the same split `summariseBillableRuns` makes. */
export function toToolCallEntries(rows: ToolCallRow[]): ToolCallEntry[] {
  return rows.map((row) => ({
    id: row.id,
    agentName: row.agent_name,
    toolName: row.tool_name,
    ok: row.ok === 1,
    at: new Date(row.at).toISOString(),
  }));
}

/**
 * One customer's own history, newest first.
 *
 * PRUNES FIRST, and that is the whole retention mechanism: no cron, no sweep,
 * no alarm. The rows that age out are ones nobody can see any more anyway, so
 * deleting them at the moment somebody looks costs a customer's page load and
 * saves a scheduled fan-out across every Durable Object in the product - the
 * same stance settlement takes in `billing.ts`.
 */
export function listEndUserToolCalls(
  sql: SqlTaggedTemplate,
  params: { endUserId: string; agentName?: string; limit?: number },
  now = Date.now(),
): ToolCallEntry[] {
  const cutoff = now - TOOL_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  sql`DELETE FROM end_user_tool_call WHERE at < ${cutoff}`;
  const limit = Math.min(Math.max(params.limit ?? 100, 1), 500);
  const rows = params.agentName
    ? sql<ToolCallRow>`
        SELECT id, agent_name, tool_name, ok, at FROM end_user_tool_call
        WHERE end_user_id = ${params.endUserId} AND agent_name = ${params.agentName}
        ORDER BY at DESC LIMIT ${limit}
      `
    : sql<ToolCallRow>`
        SELECT id, agent_name, tool_name, ok, at FROM end_user_tool_call
        WHERE end_user_id = ${params.endUserId}
        ORDER BY at DESC LIMIT ${limit}
      `;
  return toToolCallEntries(rows);
}
