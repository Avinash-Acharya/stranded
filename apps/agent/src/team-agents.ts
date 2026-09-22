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
  /**
   * Platform kill switch (pivot doc §10). ISO timestamp an operator suspended
   * this definition, or NULL. Every instance of the definition stops at once -
   * the owner's and every end user's - because this is the definition
   * registry, not the instance one.
   *
   * WHY NOT A `status` VALUE. `status` is the builder's own lifecycle
   * (active/archived/destroying) and three things already read it: the
   * archive flow frees an agent slot against the plan cap, `agentNamesForFanout`
   * excludes 'destroying', and the builder's UI drives off it. A suspension
   * is none of those. It must not free a slot (that would reward getting
   * suspended with room to make another one), it must survive archive and
   * unarchive, and above all the builder must not be able to clear it by
   * flipping their own agent back to active. A separate column makes
   * "operator-only, orthogonal to lifecycle" true by construction instead of
   * by every future reader of `status` remembering it.
   *
   * The builder still SEES the agent, deliberately - it stays in the registry
   * and in fan-out. Hiding it would mean an agent that stopped working with
   * no visible reason, and the reason is exactly what they need.
   */
  suspended_at: string | null;
  suspended_reason: string | null;
  /**
   * The builder's grant: may this agent's CUSTOMERS reach it over the inbound
   * MCP endpoint (`/api/mcp/u/<org>`, 16 Sep 2026)? 0 or 1, off by default.
   *
   * A capability grant with the same posture as `end_user_schedules`: written
   * only by a human on the builder's own Connections tab, never by
   * `applyConfigPatch` and so never proposable by the model whose reach it
   * governs (KB §16). What it governs is spend - `ask_agent` runs a real turn
   * on the builder's model key, unattended, from somebody's editor, where a
   * retry loop is an ordinary Tuesday.
   *
   * Lives here rather than in `agent_profile` because of who reads it: the
   * customer's MCP server needs every agent's answer at once, on every
   * `initialize` and `tools/list`. See team.ts's migration for why that makes
   * the registry the right table rather than a convenient one.
   */
  end_user_mcp: number; // SQLite boolean: 0 or 1
  /**
   * Does this agent charge (17 Sep 2026)? 0 or 1, off by default and off for
   * every agent that existed before pricing did.
   *
   * Set by `web` whenever a builder saves their Pricing tab - on when at
   * least one live tier exists, off when they remove the last one. NOT
   * derived, and it cannot be: the meter refuses a customer holding no
   * grant, so "this customer has no allowance rows" has to mean *free* on an
   * agent with no plans and *refuse* on an agent with plans, and nothing in
   * this Durable Object can tell those apart on its own. Reading D1 to find
   * out is not available here and never will be (CLAUDE.md).
   *
   * The same capability-grant posture as `end_user_mcp` above, and for a
   * sharper reason: this one decides what a customer is charged for, so an
   * agent able to propose it would be an agent able to rewrite its own
   * terms.
   */
  metered: number; // SQLite boolean: 0 or 1
  /**
   * May this agent's CUSTOMERS arm their own schedules (17 Sep 2026)? 0 or 1,
   * off by default.
   *
   * A MIRROR, NOT THE SOURCE OF TRUTH, and the distinction is the whole
   * reason this column needs a comment. The authoritative copy is
   * `agent_profile.end_user_schedules` on the agent's own Durable Object,
   * which is where `replaceEndUserTasks` and `runEndUserTask` re-read it at
   * write and fire time so a revocation lands immediately. Nothing is ever
   * permitted on the strength of this column.
   *
   * What it is for is the one question the profile cannot answer cheaply:
   * "which of this operator's agents offer schedules?", asked by a
   * customer's dashboard on every load. In the profile that is a fan-out
   * across every agent DO per request - exactly the cost `purpose`,
   * `end_user_mcp` and `metered` are all on this table to avoid. So this is
   * a display hint, in the same family as `current_stage`, and the surfaces
   * that read it are the ones deciding whether to DRAW a control, never the
   * ones deciding whether to honour it.
   *
   * Written in the same request that writes the profile (see the config
   * PATCH in server.ts), so the two can only disagree if one half of that
   * request failed. The consequence of a disagreement is bounded by the
   * paragraph above: a stale 1 draws a tab whose own read then says the
   * grant is off, and a stale 0 hides a tab whose feature still works from
   * its URL.
   */
  end_user_schedules: number; // SQLite boolean: 0 or 1
  /**
   * MIRROR of `agent_profile.end_user_webhooks` (22 Sep 2026): may a customer
   * of this agent arm an inbound webhook on their own instance?
   *
   * Everything said about `end_user_schedules` above applies word for word -
   * a display hint, never a permission. The enforcement is two places
   * neither of which reads this: `issueEndUserHookRoute` refuses to mint a
   * URL without the real grant, and `handleWebhook` re-reads it at fire time
   * so a revocation stops an armed hook.
   *
   * It is here for the same one reason the others are: the customer's
   * Triggers tab decides whether to exist for EVERY agent of an operator at
   * once, and asking each definition's Durable Object is a wake per row.
   */
  end_user_webhooks: number; // SQLite boolean: 0 or 1
  /**
   * MIRROR of `agent_profile.end_user_uploads` (18 Sep 2026): may a customer
   * of this agent attach an image?
   *
   * Everything the paragraphs above say about `end_user_schedules` applies
   * here word for word - a display hint, never a permission, re-read from the
   * profile in `beforeTurn` where it is actually enforced
   * (`stripEndUserMedia`). It is on this table for the same one reason: the
   * customer's chat has to decide whether to draw a paperclip, and asking the
   * agent's own Durable Object would be a wake per agent per page load.
   *
   * A stale 1 draws a paperclip whose upload the next turn then strips; a
   * stale 0 hides a control for a capability that would have worked. Both are
   * cosmetic, which is the property that makes a mirror safe.
   */
  end_user_uploads: number; // SQLite boolean: 0 or 1
  /**
   * MIRROR of the agent's Slack app settings (22 Sep 2026): has this builder
   * registered a Slack app for this agent AND switched on the customer
   * install?
   *
   * Two facts collapsed into one boolean on purpose. The customer-visible
   * question is "can I put this agent in my own Slack", and that is only yes
   * when both halves hold - a grant with no app behind it is a button that
   * cannot work, and an app with the grant off is the builder's own
   * workspace, which is not this customer's business.
   *
   * It is on this table for the reason every mirror here is: the customer's
   * dashboard decides whether to draw a Triggers row for EVERY agent of an
   * operator at once, and asking the definition's own Durable Object per
   * agent is a wake per row. A display hint and never a permission - the
   * install callback re-reads the real grant, because a consent screen can
   * be open while it is withdrawn.
   */
  end_user_install: number; // SQLite boolean: 0 or 1
}

export function listAgents(sql: SqlTaggedTemplate): TeamAgentRow[] {
  return sql<TeamAgentRow>`
    SELECT name, display_name, is_primary, status, task_count, schedule_summary, current_stage, purpose,
           created_by, created_at, updated_at, category, description, pricing_note,
           suspended_at, suspended_reason, end_user_mcp, metered, end_user_schedules,
           end_user_uploads, end_user_install, end_user_webhooks
    FROM team_agents
    ORDER BY created_at ASC
  `;
}

/**
 * The kill switch's write side - see TeamAgentRow.suspended_at for why this
 * is its own column rather than a `status` value.
 *
 * `updated_at` is deliberately NOT touched. That column is the builder's own
 * "when did I last change this", surfaced in their UI; an operator action is
 * not an edit they made, and moving it would make a suspension look like
 * their own last change.
 */
export function setAgentSuspension(
  sql: SqlTaggedTemplate,
  name: string,
  suspension: { at: string; reason: string } | null,
): void {
  sql`
    UPDATE team_agents
    SET suspended_at = ${suspension ? suspension.at : null},
        suspended_reason = ${suspension ? suspension.reason : null}
    WHERE name = ${name}
  `;
}

/**
 * Reads one definition's suspension without pulling the whole registry, since
 * this is on the per-turn path (server.ts's beforeTurn). An unknown name reads
 * as not suspended: the callers all validate existence separately, and a
 * missing row must not become an outage for an agent that does exist.
 */
export function getAgentSuspension(
  sql: SqlTaggedTemplate,
  name: string,
): { at: string; reason: string } | null {
  const row = sql<{ suspended_at: string | null; suspended_reason: string | null }>`
    SELECT suspended_at, suspended_reason FROM team_agents WHERE name = ${name}
  `[0];
  if (!row?.suspended_at) return null;
  return { at: row.suspended_at, reason: row.suspended_reason ?? "" };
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

/**
 * The inbound-MCP grant's write side. A single narrow UPDATE rather than a
 * field on any whole-object write: this is a permission, and the way a
 * permission gets flipped by accident is riding along inside a form save that
 * carried a stale copy of it.
 *
 * `updated_at` moves, unlike the kill switch's write - this one IS the
 * builder's own change to their own agent, which is exactly what that column
 * means.
 */
/**
 * The meter's on switch - see TeamAgentRow.metered. Written only from the
 * builder's own Pricing tab, and its own function rather than a field on a
 * broader write for the same reason `setAgentEndUserMcp` is: a permission
 * does not belong in a call that replays a form's whole state.
 */
export function setAgentMetered(sql: SqlTaggedTemplate, name: string, metered: boolean): void {
  sql`
    UPDATE team_agents
    SET metered = ${metered ? 1 : 0},
        updated_at = ${new Date().toISOString()}
    WHERE name = ${name}
  `;
}

/**
 * Asked once per end-user turn, so it reads one column rather than the row.
 * An unknown agent name answers false - an agent that is not in the registry
 * cannot have had a price declared for it, and refusing a turn on the basis
 * of a missing row would turn a lookup miss into an outage.
 */
export function isAgentMetered(sql: SqlTaggedTemplate, name: string): boolean {
  const row = sql<{ metered: number }>`
    SELECT metered FROM team_agents WHERE name = ${name}
  `[0];
  return (row?.metered ?? 0) === 1;
}

/**
 * Mirror the builder's `end_user_schedules` grant onto the registry - see
 * TeamAgentRow.end_user_schedules for why a mirror exists at all, and why
 * nothing may be permitted on the strength of it.
 *
 * `updated_at` moves, like `setAgentMetered` and unlike the kill switch: this
 * IS the builder's own change to their own agent.
 */
export function setAgentEndUserSchedules(
  sql: SqlTaggedTemplate,
  name: string,
  enabled: boolean,
): void {
  sql`
    UPDATE team_agents
    SET end_user_schedules = ${enabled ? 1 : 0},
        updated_at = ${new Date().toISOString()}
    WHERE name = ${name}
  `;
}

/**
 * Mirror the builder's `end_user_uploads` grant onto the registry - see
 * TeamAgentRow.end_user_uploads. Same shape and same rules as
 * `setAgentEndUserSchedules` above.
 */
export function setAgentEndUserUploads(
  sql: SqlTaggedTemplate,
  name: string,
  enabled: boolean,
): void {
  sql`
    UPDATE team_agents
    SET end_user_uploads = ${enabled ? 1 : 0},
        updated_at = ${new Date().toISOString()}
    WHERE name = ${name}
  `;
}

/**
 * Mirror "this agent lets its customers arm their own webhook" onto the
 * registry - see TeamAgentRow.end_user_webhooks. Same shape and same rules as
 * `setAgentEndUserSchedules` above, and written from the same place: the
 * builder's config save.
 */
export function setAgentEndUserWebhooks(
  sql: SqlTaggedTemplate,
  name: string,
  enabled: boolean,
): void {
  sql`
    UPDATE team_agents
    SET end_user_webhooks = ${enabled ? 1 : 0},
        updated_at = ${new Date().toISOString()}
    WHERE name = ${name}
  `;
}

/**
 * Mirror "this agent offers a Slack install to its customers" onto the
 * registry - see TeamAgentRow.end_user_install. Same shape and same rules as
 * `setAgentEndUserSchedules` above, and written from the same place: the
 * builder saving their Slack app settings.
 */
export function setAgentEndUserInstall(
  sql: SqlTaggedTemplate,
  name: string,
  enabled: boolean,
): void {
  sql`
    UPDATE team_agents
    SET end_user_install = ${enabled ? 1 : 0},
        updated_at = ${new Date().toISOString()}
    WHERE name = ${name}
  `;
}

export function setAgentEndUserMcp(sql: SqlTaggedTemplate, name: string, enabled: boolean): void {
  sql`
    UPDATE team_agents
    SET end_user_mcp = ${enabled ? 1 : 0},
        updated_at = ${new Date().toISOString()}
    WHERE name = ${name}
  `;
}
