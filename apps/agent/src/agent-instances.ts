import type { SqlTaggedTemplate } from "./team-agents";

// The paired table to `team_agents` in the definition/instance split (pivot
// doc §8, 14 Sep 2026 - see agent-instance.ts's header for the full
// reasoning). `team_agents` is the DEFINITION registry; this is the
// INSTANCE registry - which Durable Objects exist for a given definition,
// and who each one belongs to (`end_user_id = NULL` meaning the builder's
// own "owner instance" - the only kind that exists today).
//
// TeamDO (team.ts) owns the `CREATE TABLE IF NOT EXISTS agent_instances`
// DDL itself, inline in ensureReady() beside team_agents' own - same reason
// team-agents.ts's module comment gives for that split: this repo's vitest
// setup has no @cloudflare/vitest-pool-workers, so keeping the query logic
// here (parameterized on the same `SqlTaggedTemplate` seam team-agents.ts
// already defines - reused, not redefined, so the two never drift apart)
// lets agent-instances.test.ts exercise it against real embedded SQLite
// (node:sqlite) instead of a hand-rolled Map.
//
// Nothing reads this table to make a decision yet - no code branches on
// "does this definition have more than one instance". It exists now so
// stage 2/3 (pivot doc §11 - a per-agent analytics panel, a usage count,
// eventually routing) have real data to read instead of nothing, and so the
// registry write happens in the same commit as every other definition
// lifecycle event (register/destroy) rather than being bolted on later
// against unknown historical data - the same "cannot be backfilled, so it
// ships with the thing it measures" reasoning CLAUDE.md's build order gives
// for run-outcome logging.

export interface AgentInstanceRow {
  /** The Durable Object id - `agent-instance.ts`'s `instanceKeyFor()`. */
  instance_key: string;
  /** Foreign key (app-level, not a SQL constraint - see team-agents.ts's own
   *  PRIMARY KEY-only enforcement) into this team's `team_agents.name`. */
  definition_name: string;
  /** NULL = the builder's own instance. A real value, once end-user auth
   *  exists, is that person's id. */
  end_user_id: string | null;
  created_at: string;
}

export function listInstances(sql: SqlTaggedTemplate, definitionName: string): AgentInstanceRow[] {
  return sql<AgentInstanceRow>`
    SELECT instance_key, definition_name, end_user_id, created_at
    FROM agent_instances
    WHERE definition_name = ${definitionName}
    ORDER BY created_at ASC
  `;
}

// End-user auth (14 Sep 2026): a targeted single-row check, for the hot path
// (server.ts's WS-fallback branch, once per connection attempt) that only
// needs "does this exact instance already exist" - not the whole
// definition's roster listInstances above returns. Deliberately separate
// rather than `listInstances(...).some(...)`: that would fetch every
// instance of a definition on every single end-user connection, which is
// the per-request cost /api/team/connections/overview's own comment already
// calls out as the thing to avoid.
export function hasInstance(sql: SqlTaggedTemplate, instanceKey: string): boolean {
  const rows = sql<{ instance_key: string }>`
    SELECT instance_key FROM agent_instances WHERE instance_key = ${instanceKey} LIMIT 1
  `;
  return rows.length > 0;
}

/**
 * Strict insert for a genuinely new instance - throws on a duplicate
 * `instance_key` via the table's own PRIMARY KEY constraint, same
 * "PRIMARY KEY constraint, not app-level logic" posture team-agents.ts's
 * `registerAgent` documents for the identical reason. Every caller today
 * only ever registers the owner instance immediately after `team_agents`'
 * own insert succeeded, which already proves the name (and therefore this
 * key) is fresh - see team.ts's `registerAgent`.
 */
export function registerInstance(
  sql: SqlTaggedTemplate,
  instanceKey: string,
  definitionName: string,
  endUserId: string | null,
): void {
  sql`
    INSERT INTO agent_instances (instance_key, definition_name, end_user_id, created_at)
    VALUES (${instanceKey}, ${definitionName}, ${endUserId}, ${new Date().toISOString()})
  `;
}

/**
 * Backfill-only insert for a definition that existed before this table did
 * (every agent created before 14 Sep 2026) - silently no-ops on a key that
 * already exists rather than throwing, which is the opposite contract from
 * `registerInstance` above and deliberately so: this runs on every
 * `listAgents()` call (team.ts), not just at creation time, so it has to be
 * safe to call repeatedly against a definition it already backfilled. Same
 * "read-through, self-healing" idiom this codebase already uses for the
 * legacy OAuth-grant fallback (mcp-oauth-provider.ts).
 */
export function backfillOwnerInstance(
  sql: SqlTaggedTemplate,
  instanceKey: string,
  definitionName: string,
): void {
  sql`
    INSERT OR IGNORE INTO agent_instances (instance_key, definition_name, end_user_id, created_at)
    VALUES (${instanceKey}, ${definitionName}, NULL, ${new Date().toISOString()})
  `;
}

export function removeInstance(sql: SqlTaggedTemplate, instanceKey: string): void {
  sql`DELETE FROM agent_instances WHERE instance_key = ${instanceKey}`;
}

/**
 * Removes every instance row for a destroyed definition. Today that is
 * always exactly one (the owner), since nothing mints a second instance
 * yet. KNOWN GAP, same shape as `team_agents`' own history: when end-user
 * instances exist for real, this only cleans the registry rows - it does
 * not tear down the Durable Objects behind them. `agent-destroy.ts`'s
 * teardown sequence will need to enumerate `agent_instances` and destroy
 * each one before this is called, the same way it enumerates `team_agents`
 * today (`destroyAllTeamAgents`) rather than assuming a fixed name list.
 */
export function removeInstancesForDefinition(sql: SqlTaggedTemplate, definitionName: string): void {
  sql`DELETE FROM agent_instances WHERE definition_name = ${definitionName}`;
}
