// Task 2 of the onboarding redesign (see .superpowers/sdd/onboarding-redesign-tasks):
// the Team DO's registry of which agents exist for a team - a pointer/index
// (name, display name, status, two display-hint columns) only. This is
// explicitly *not* an agent's actual config - that stays on that agent's own
// Durable Object per Task 1's agent_profile/agent_tasks tables (agent-profile.ts).
//
// The query logic against `team_agents` lives here, parameterized on a
// minimal SQL interface matching Agent's own `this.sql` tagged template -
// the same seam the Agents SDK itself uses (see SqlTaggedTemplate in
// agents/chat's resumable-stream.ts: "Allows ResumableStream to work with
// the Agent's SQLite without depending on the full Agent class"). TeamDO
// (team.ts) still owns the `CREATE TABLE IF NOT EXISTS team_agents` DDL
// itself, inline in ensureReady(), matching the exact idiom already used for
// team_soul/activity_log there - this module only holds the CRUD.
//
// Extracted to its own module (rather than inlined as TeamDO methods, unlike
// most of team.ts) because this repo's vitest setup has no
// @cloudflare/vitest-pool-workers (see agent-profile.ts's comment on the
// same gap) - keeping the query logic here, decoupled from the real Agent
// class, lets team-agents.test.ts exercise it against a real embedded SQLite
// (node:sqlite) instead of a hand-rolled Map. That matters specifically for
// this table because "reject a duplicate name" is a PRIMARY KEY constraint,
// not app-level logic - a fake that didn't actually enforce it wouldn't be
// testing real behavior.
//
// DEFINITION vs INSTANCE (pivot doc §8, 14 Sep 2026): this table is the
// agent DEFINITION registry - name, display name, purpose, status; what a
// builder created and what would be listed/rated. The paired INSTANCE
// registry - which Durable Objects exist for a definition, and who each one
// belongs to - is `agent-instances.ts` / `agent_instances`. See
// `agent-instance.ts`'s header for the full reasoning and the addressing
// function (`instanceKeyFor`) both sides build on.

export type SqlTaggedTemplate = {
  <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: (string | number | boolean | null)[]
  ): T[];
};

export interface TeamAgentRow {
  name: string;
  display_name: string;
  is_primary: number; // SQLite boolean: 0 or 1
  status: "active" | "archived" | "destroying";
  task_count: number;
  schedule_summary: string | null;
  // Live "what is this agent doing right now" label (stage visibility
  // feature) - pushed here by the agent's own DO from its beforeToolCall/
  // afterToolCall/onChatResponse hooks (server.ts), the same
  // denormalized-onto-the-registry pattern updateAgentSummary already uses
  // for taskCount/scheduleSummary. NULL means idle/unknown, never a
  // placeholder string - the /agents and /agents/:name pages only render a
  // badge when this is non-null.
  current_stage: string | null;
  // One line saying what this agent is FOR (agent-profile.ts's agentPurpose),
  // denormalized here from `agent_profile.instructions` on the agent's own DO
  // - the same pattern task_count/schedule_summary already use, and for the
  // same reason: the registry is the only place anything can ask about every
  // agent at once without waking all five.
  //
  // NULL until that agent's config is next saved, which is deliberate. The
  // alternative was reading it live, and a fan-out across five agent DOs on
  // every inbound MCP request is exactly the per-request cost
  // /api/team/connections/overview is a page-load read to avoid. Everything
  // rendering this degrades to the display name, which is what it showed
  // before the column existed.
  purpose: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  // Build order item 4 (14 Sep 2026): listing metadata for the eventual
  // stage-2 marketplace page. Free text, builder-set, NULL until a builder
  // fills them in via the edit form - see team.ts's ensureReady for why
  // there's no fixed category taxonomy yet. `pricing_note` is descriptive
  // only, never enforced - Stranded is not in the money flow (BYOP).
  category: string | null;
  description: string | null;
  pricing_note: string | null;
}

export function listAgents(sql: SqlTaggedTemplate): TeamAgentRow[] {
  return sql<TeamAgentRow>`
    SELECT name, display_name, is_primary, status, task_count, schedule_summary, current_stage, purpose,
           created_by, created_at, updated_at, category, description, pricing_note
    FROM team_agents
    ORDER BY created_at ASC
  `;
}

// No ON CONFLICT clause on purpose: a duplicate `name` must throw via
// team_agents' own PRIMARY KEY constraint, not be silently upserted. Task 3's
// caller is expected to have already uniqueness-checked via listAgents() -
// this is the backstop, not the primary check.
export function registerAgent(
  sql: SqlTaggedTemplate,
  name: string,
  displayName: string,
  isPrimary: boolean,
  createdBy: string,
): void {
  const now = new Date().toISOString();
  sql`
    INSERT INTO team_agents
      (name, display_name, is_primary, status, task_count, schedule_summary, created_by, created_at, updated_at)
    VALUES
      (${name}, ${displayName}, ${isPrimary ? 1 : 0}, 'active', 0, NULL, ${createdBy}, ${now}, ${now})
  `;
}

// Deliberately no existence check first: an UPDATE against a name that no
// longer exists (a summary RPC racing removeAgent) simply matches zero rows,
// which is not an error - "just no-ops if the row doesn't exist" per the brief.
export function updateAgentSummary(
  sql: SqlTaggedTemplate,
  name: string,
  summary: { taskCount: number; scheduleSummary: string | null; purpose?: string | null },
): void {
  sql`
    UPDATE team_agents
    SET task_count = ${summary.taskCount},
        schedule_summary = ${summary.scheduleSummary},
        purpose = ${summary.purpose ?? null},
        updated_at = ${new Date().toISOString()}
    WHERE name = ${name}
  `;
}

// Deliberately separate from updateAgentSummary rather than folded into it:
// that RPC fires from the config-patch flow (whole-object writes with both
// fields always in hand), while this fires from the per-turn tool-call hooks
// below, which only ever know the stage, never the task count/schedule. Same
// no-existence-check reasoning as updateAgentSummary - a stage update racing
// removeAgent just no-ops.
export function updateAgentStage(sql: SqlTaggedTemplate, name: string, stage: string | null): void {
  sql`
    UPDATE team_agents
    SET current_stage = ${stage}, updated_at = ${new Date().toISOString()}
    WHERE name = ${name}
  `;
}

export function markAgentDestroying(sql: SqlTaggedTemplate, name: string): void {
  sql`
    UPDATE team_agents
    SET status = 'destroying', updated_at = ${new Date().toISOString()}
    WHERE name = ${name}
  `;
}

export function removeAgent(sql: SqlTaggedTemplate, name: string): void {
  sql`DELETE FROM team_agents WHERE name = ${name}`;
}

// The only field editable after creation (Global Constraint 4).
export function setAgentDisplayName(sql: SqlTaggedTemplate, name: string, displayName: string): void {
  sql`
    UPDATE team_agents
    SET display_name = ${displayName}, updated_at = ${new Date().toISOString()}
    WHERE name = ${name}
  `;
}

// Build order item 4's listing metadata - see TeamAgentRow's own comment.
// Same no-existence-check posture as updateAgentSummary/updateAgentStage: a
// write racing removeAgent just matches zero rows.
export function setAgentMetadata(
  sql: SqlTaggedTemplate,
  name: string,
  metadata: { category: string | null; description: string | null; pricingNote: string | null },
): void {
  sql`
    UPDATE team_agents
    SET category = ${metadata.category},
        description = ${metadata.description},
        pricing_note = ${metadata.pricingNote},
        updated_at = ${new Date().toISOString()}
    WHERE name = ${name}
  `;
}
