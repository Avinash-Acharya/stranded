import {
  type AgentProfileRow,
  type AgentProfileWrite,
  type RecommendedConnection,
  type AgentTaskRow,
  DEFAULT_ENABLED_VENDOR_IDS,
  DEFAULT_PROFILE_TOOL_IDS,
  TOOL_CATALOG_ENTRIES,
  agentPurpose,
} from "./agent-profile";
import { validateSchedule } from "./schedule-validation";
import type { SqlTaggedTemplate } from "./team-agents";

// Task 6 of the onboarding redesign (see .superpowers/sdd/onboarding-redesign-tasks):
// the write path Tasks 1-5 read but never built - a partial update to
// `agent_profile` and/or a full replacement of `agent_tasks`, validated
// against Think's scheduling DSL (schedule-validation.ts) *before* any row
// is written, then reconciled against the live agent DO (Global Constraint
// 6 - see applyConfigPatch's comment below, and server.ts's
// `StrandedAgent.applyConfigPatch`, the one caller).
//
// Same reasoning as team-agents.ts for why this lives here rather than
// inline in server.ts's `StrandedAgent` class: this repo's vitest setup has
// no @cloudflare/vitest-pool-workers, so nothing that touches a real
// Durable Object is reachable from a test. Parameterizing every write on the
// same `SqlTaggedTemplate` shape `this.sql` satisfies (team-agents.ts's own
// type, reused rather than duplicated) plus a plain no-arg `reconcile`
// function lets agent-config.test.ts exercise the real CRUD against a real
// embedded SQLite (node:sqlite) and assert on a spy in place of
// `this.internal_reconcileScheduledTasks()` - the only piece Think itself
// still owns.

export interface AgentProfilePatch {
  instructions?: string;
  tools?: string[];
  /** What the onboarding chat decided this agent needs to be connected to -
   *  a note for the human running the connect step, not a permission. See
   *  `recommended_connections` on AgentProfileRow for why the distinction
   *  from `enabled_vendors` is load-bearing. Shape-checked here; whether a
   *  non-null `vendorId` names a real catalog entry is checked in server.ts,
   *  which is where the (runtime-loaded) vendor catalog actually lives. */
  recommendedConnections?: RecommendedConnection[];
}

export interface AgentTaskInput {
  /** Present + matching an existing row's id = update-in-place (keeps
   *  created_at/last_run_at/last_run_status); absent or unmatched = a new
   *  task. */
  id?: string;
  name: string;
  schedule: string;
  timezone: string;
  prompt: string;
  /** `undefined` = keep whatever the existing row had (or NULL for a new
   *  task); `null` = explicitly "use agent_profile.tools"; a real array =
   *  this task's own override. */
  tools?: string[] | null;
  enabled: boolean;
}

export interface ConfigPatchBody {
  profile?: AgentProfilePatch;
  /** A full replacement of the agent's task list when present - omitted
   *  entirely means "leave agent_tasks untouched". */
  tasks?: AgentTaskInput[];
}

export type ValidationResult = { ok: true } | { ok: false; error: string };

// KB §14c item 7's tool-catalog validation gap, closed here: `tools` was
// only ever shape-checked ("is this an array of strings"), never checked
// against the real catalog. A model can propose (and a human can
// good-faith-confirm) a nonexistent id like "bash" - it used to write
// clean, then resolveTools() (agent-profile.ts) would silently drop the
// unknown id at read time, leaving the agent with zero real tools and no
// error surfaced anywhere. Same fix shape as the existing schedule
// validation just below: reject at PATCH time with a plain error naming the
// bad id(s), before anything is written - the confirm-card
// (propose-config-card.tsx) already renders `patchData.error` verbatim, the
// same surface a bad schedule string already uses.
const KNOWN_TOOL_IDS = new Set(TOOL_CATALOG_ENTRIES.map((entry) => entry.id));

/** See the length check in validateConfigPatch for why this exists. */
export const MAX_RECOMMENDED_CONNECTIONS = 8;

/**
 * The ceiling on how many scheduled tasks one agent may hold (21 Sep 2026).
 *
 * DERIVED, NOT PICKED. At the 10-minute floor a task fires 6 times an hour,
 * and the team's shared trigger budget is 200 an hour
 * (`TEAM_WEBHOOK_FIRES_PER_HOUR`), so 33 saturated schedules is the point
 * where an agent's own alarms eat the budget every other trigger draws from.
 * 20 sits under that with room left for chat, webhooks and mail. Moving the
 * floor or the budget means redoing this number, and the two comments say so
 * to each other.
 *
 * WHY THERE WAS NO CAP HERE UNTIL NOW, while a customer has had
 * `MAX_END_USER_TASKS = 5` since 15 Sep 2026: the builder was treated as
 * trusted, which is true of the builder and not of the thing writing these
 * rows. `create_followup_task` is a TOOL - an agent schedules its own next
 * wake-up with it, on text that may have come off a web page
 * (KB SS16), and `INSTANCE_RUNS_PER_HOUR`'s comment already names that exact
 * loop as the runaway shape it exists to catch. A cap the model cannot talk
 * its way past is the cheaper half of that pair.
 *
 * Enforced on BOTH write paths, because they do not share one: the replace
 * path through `validateConfigPatch` (the edit form and `propose_config`),
 * and `createFollowupTask`'s single insert. A guard on only the first is a
 * guard a tool routes around.
 */
export const MAX_AGENT_TASKS = 20;

function unknownToolIds(ids: readonly string[]): string[] {
  return ids.filter((id) => !KNOWN_TOOL_IDS.has(id));
}

function unknownToolIdsError(label: string, ids: readonly string[]): string {
  const known = [...KNOWN_TOOL_IDS].join(", ") || "(none configured)";
  return `${label} contains unknown tool id(s): ${ids.join(", ")}. Known tools: ${known}`;
}

/**
 * Body-shape + schedule validation only - no `this.sql` involved, so this
 * can run ahead of any write. Checked task-by-task so the error names which
 * one is wrong (brief: "reject the whole request with a plain error naming
 * which task's schedule was invalid").
 */
export function validateConfigPatch(patch: ConfigPatchBody): ValidationResult {
  if (patch.profile !== undefined) {
    const { instructions, tools } = patch.profile;
    if (instructions !== undefined && typeof instructions !== "string") {
      return { ok: false, error: "profile.instructions must be a string" };
    }
    if (tools !== undefined && (!Array.isArray(tools) || !tools.every((t) => typeof t === "string"))) {
      return { ok: false, error: "profile.tools must be an array of strings" };
    }
    if (tools !== undefined) {
      const bad = unknownToolIds(tools);
      if (bad.length > 0) {
        return { ok: false, error: unknownToolIdsError("profile.tools", bad) };
      }
    }
    const recommended = patch.profile.recommendedConnections;
    if (recommended !== undefined) {
      if (!Array.isArray(recommended)) {
        return { ok: false, error: "profile.recommendedConnections must be an array" };
      }
      if (recommended.length > MAX_RECOMMENDED_CONNECTIONS) {
        // A bound, not a policy: this is model-authored text rendered as a
        // card each, and an agent that "needs" thirty vendors is a bad
        // proposal a human should see rejected rather than scroll through.
        return {
          ok: false,
          error: `profile.recommendedConnections has ${recommended.length} entries; at most ${MAX_RECOMMENDED_CONNECTIONS} are allowed`,
        };
      }
      for (const entry of recommended) {
        if (!entry || typeof entry !== "object") {
          return { ok: false, error: "every recommendedConnections entry must be an object" };
        }
        if (typeof entry.label !== "string" || !entry.label.trim()) {
          return { ok: false, error: "every recommendedConnections entry needs a label" };
        }
        if (typeof entry.reason !== "string") {
          return { ok: false, error: `recommendedConnections entry "${entry.label}" needs a reason` };
        }
        if (entry.vendorId !== null && typeof entry.vendorId !== "string") {
          return {
            ok: false,
            error: `recommendedConnections entry "${entry.label}" needs vendorId to be a catalog id or null`,
          };
        }
      }
    }
  }

  if (patch.tasks !== undefined) {
    if (!Array.isArray(patch.tasks)) {
      return { ok: false, error: "tasks must be an array" };
    }
    if (patch.tasks.length > MAX_AGENT_TASKS) {
      // Checked before the per-task loop so an over-long list is refused on
      // its length rather than on whatever the 21st row happens to get wrong.
      return {
        ok: false,
        error: `tasks has ${patch.tasks.length} entries; at most ${MAX_AGENT_TASKS} are allowed`,
      };
    }
    for (const task of patch.tasks) {
      const label = typeof task?.name === "string" && task.name.trim() ? task.name : "(unnamed task)";
      if (typeof task?.name !== "string" || !task.name.trim()) {
        return { ok: false, error: `every task requires a name` };
      }
      if (typeof task.schedule !== "string") {
        return { ok: false, error: `task "${label}" is missing a schedule` };
      }
      const scheduleResult = validateSchedule(task.schedule);
      if (!scheduleResult.ok) {
        return { ok: false, error: `task "${label}": ${scheduleResult.error}` };
      }
      if (typeof task.timezone !== "string" || !task.timezone.trim()) {
        return { ok: false, error: `task "${label}" is missing a timezone` };
      }
      if (typeof task.prompt !== "string" || !task.prompt.trim()) {
        return { ok: false, error: `task "${label}" is missing a prompt` };
      }
      if (typeof task.enabled !== "boolean") {
        return { ok: false, error: `task "${label}" is missing enabled (boolean)` };
      }
      if (task.tools !== undefined && task.tools !== null) {
        if (!Array.isArray(task.tools) || !task.tools.every((t) => typeof t === "string")) {
          return { ok: false, error: `task "${label}".tools must be an array of strings or null` };
        }
        const bad = unknownToolIds(task.tools);
        if (bad.length > 0) {
          return { ok: false, error: unknownToolIdsError(`task "${label}".tools`, bad) };
        }
      }
    }
  }

  return { ok: true };
}

export function getAgentProfileRow(sql: SqlTaggedTemplate): AgentProfileRow | null {
  const rows = sql<AgentProfileRow>`SELECT * FROM agent_profile WHERE id = 1`;
  return rows[0] ?? null;
}

export function writeAgentProfile(sql: SqlTaggedTemplate, row: AgentProfileWrite): void {
  sql`
    INSERT INTO agent_profile (id, name, instructions, tools, enabled_vendors, model_override, updated_at, disabled_mcp_tools, recommended_connections, configured_at)
    VALUES (1, ${row.name}, ${row.instructions}, ${row.tools}, ${row.enabled_vendors}, ${row.model_override}, ${row.updated_at}, ${row.disabled_mcp_tools}, ${row.recommended_connections}, ${row.configured_at})
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      instructions = excluded.instructions,
      tools = excluded.tools,
      enabled_vendors = excluded.enabled_vendors,
      model_override = excluded.model_override,
      updated_at = excluded.updated_at,
      disabled_mcp_tools = excluded.disabled_mcp_tools,
      recommended_connections = excluded.recommended_connections,
      configured_at = excluded.configured_at
  `;
}

// Only `instructions`/`tools` are ever patched (brief item 1's exact list) -
// `model_override` and `name` are carried through unchanged from whatever
// row already existed, never touched by this path. `enabled_vendors` is the
// same: carried through unchanged, never accepted as part of a patch body at
// all (not even in `AgentProfilePatch`'s type) - see that field's own
// comment on `AgentProfileRow` for why (KB §16's security line: nothing the
// model reads may widen what an agent may do).
export function mergeProfilePatch(
  current: AgentProfileWrite | null,
  patch: AgentProfilePatch,
  agentName: string,
  now: string,
): AgentProfileWrite {
  return {
    id: 1,
    name: current?.name ?? agentName,
    instructions: patch.instructions ?? current?.instructions ?? "",
    tools:
      patch.tools !== undefined
        ? JSON.stringify(patch.tools)
        : (current?.tools ?? JSON.stringify(DEFAULT_PROFILE_TOOL_IDS)),
    enabled_vendors: current?.enabled_vendors ?? JSON.stringify(DEFAULT_ENABLED_VENDOR_IDS),
    model_override: current?.model_override ?? null,
    updated_at: now,
    disabled_mcp_tools: current?.disabled_mcp_tools ?? "{}",
    // Unlike `enabled_vendors` above, this IS patchable - it grants nothing.
    // Omitted means "leave what was there", so a later instructions-only
    // edit from the agent form doesn't wipe what onboarding recorded.
    recommended_connections:
      patch.recommendedConnections !== undefined
        ? JSON.stringify(patch.recommendedConnections)
        : (current?.recommended_connections ?? "[]"),
    // Stamped here and only here: this function is the single path a human's
    // save or a confirmed propose_config takes, so reaching it is what
    // "configured" means. `?? now` rather than `= now` so it keeps saying when
    // the agent was *first* configured, across every later edit.
    configured_at: current?.configured_at ?? now,
  };
}

// Human-readable summary of a profile write, for the Activity log (KB
// §9d.1's customer-facing feed - "changes in property... new task added" is
// otherwise invisible there, since a config PATCH never used to write a row
// at all). Diffs the row actually being written against whatever was there
// before, not the raw patch body - re-submitting an unchanged value (a
// no-op save from the edit form) correctly produces no entry rather than a
// misleading "instructions updated".
export function diffProfile(before: AgentProfileWrite | null, after: AgentProfileWrite): string[] {
  const parts: string[] = [];
  if ((before?.instructions ?? "") !== after.instructions) {
    parts.push("instructions updated");
  }
  const beforeTools = new Set<string>(before ? (JSON.parse(before.tools) as string[]) : []);
  const afterTools = new Set<string>(JSON.parse(after.tools) as string[]);
  const added = [...afterTools].filter((t) => !beforeTools.has(t));
  const removed = [...beforeTools].filter((t) => !afterTools.has(t));
  if (added.length > 0 || removed.length > 0) {
    const bits: string[] = [];
    if (added.length > 0) bits.push(`+${added.join(", +")}`);
    if (removed.length > 0) bits.push(`-${removed.join(", -")}`);
    parts.push(`tools ${bits.join(" ")}`);
  }
  return parts;
}

// Same reasoning as diffProfile, against the fully-resolved replacement
// rows (post buildReplacementTaskRows) rather than the raw task inputs -
// both sides are then real AgentTaskRows, so the comparison doesn't need to
// re-derive resolved `tools`/`enabled` encoding a second time.
export function diffTasks(existing: readonly AgentTaskRow[], next: readonly AgentTaskRow[]): string[] {
  const existingById = new Map(existing.map((r) => [r.id, r]));
  const nextIds = new Set(next.map((r) => r.id));
  const added = next.filter((r) => !existingById.has(r.id));
  const removed = existing.filter((r) => !nextIds.has(r.id));
  const updated = next.filter((r) => {
    const before = existingById.get(r.id);
    if (!before) return false;
    return (
      before.name !== r.name ||
      before.schedule !== r.schedule ||
      before.timezone !== r.timezone ||
      before.prompt !== r.prompt ||
      before.tools !== r.tools ||
      before.enabled !== r.enabled
    );
  });
  const parts: string[] = [];
  if (added.length > 0) parts.push(`${added.length} task added (${added.map((r) => r.name).join(", ")})`);
  if (updated.length > 0)
    parts.push(`${updated.length} task updated (${updated.map((r) => r.name).join(", ")})`);
  if (removed.length > 0)
    parts.push(`${removed.length} task removed (${removed.map((r) => r.name).join(", ")})`);
  return parts;
}

export function getAgentTaskRows(sql: SqlTaggedTemplate): AgentTaskRow[] {
  return sql<AgentTaskRow>`SELECT * FROM agent_tasks ORDER BY created_at ASC`;
}

// Full replace: every existing row is deleted and every row from `rows` is
// inserted, in one pass - "a full replacement of agent_tasks (array of task
// objects)" per the brief, not a diff/upsert. Deliberately not wrapped in an
// explicit transaction: `this.sql` (the Agents SDK's DO SQLite binding) runs
// each statement synchronously against the DO's own storage, and Durable
// Object JS execution doesn't yield between these calls (no `await` inside
// this loop) - the same "no interleaving between awaits" guarantee this
// codebase already leans on elsewhere (team.ts's inFlightOAuthRefresh
// comment).
export function replaceAgentTasks(sql: SqlTaggedTemplate, rows: readonly AgentTaskRow[]): void {
  sql`DELETE FROM agent_tasks`;
  for (const row of rows) {
    sql`
      INSERT INTO agent_tasks
        (id, name, schedule, timezone, prompt, tools, enabled, last_run_at, last_run_status, created_at, updated_at)
      VALUES
        (${row.id}, ${row.name}, ${row.schedule}, ${row.timezone}, ${row.prompt}, ${row.tools},
         ${row.enabled}, ${row.last_run_at}, ${row.last_run_status}, ${row.created_at}, ${row.updated_at})
    `;
  }
}

// Pure mapping from the client's task-input shape to full `AgentTaskRow`s -
// an input whose `id` matches an existing row keeps that row's
// `created_at`/`last_run_at`/`last_run_status` (an edit, not a fresh task);
// anything else (`id` omitted, or an `id` that doesn't match any existing
// row - e.g. a stale id from a second browser tab) is treated as brand new.
export function buildReplacementTaskRows(
  existingRows: readonly AgentTaskRow[],
  inputs: readonly AgentTaskInput[],
  now: string,
  genId: () => string,
): AgentTaskRow[] {
  const existingById = new Map(existingRows.map((r) => [r.id, r]));
  return inputs.map((input) => {
    const existing = input.id ? existingById.get(input.id) : undefined;
    const tools =
      input.tools === undefined
        ? (existing?.tools ?? null)
        : input.tools === null
          ? null
          : JSON.stringify(input.tools);
    return {
      id: existing?.id ?? input.id ?? genId(),
      name: input.name,
      schedule: input.schedule,
      timezone: input.timezone,
      prompt: input.prompt,
      tools,
      enabled: input.enabled ? 1 : 0,
      last_run_at: existing?.last_run_at ?? null,
      last_run_status: existing?.last_run_status ?? null,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
  });
}

// The two registry display hints (team_agents.task_count/schedule_summary -
// team-agents.ts) computed from this agent's own current `agent_tasks` rows.
// `taskCount` is every row (enabled or not - "how many tasks does this agent
// have" is a count of rows, not just active ones); `scheduleSummary`
// describes only the enabled ones, since a disabled task never actually
// runs. `null` (not "no tasks") when nothing is currently enabled, so the
// registry/UI can distinguish "has tasks, all off" from "never configured".
export function summarizeTasks(rows: readonly AgentTaskRow[]): {
  taskCount: number;
  scheduleSummary: string | null;
} {
  const enabled = rows.filter((r) => r.enabled);
  if (enabled.length === 0) {
    return { taskCount: rows.length, scheduleSummary: null };
  }
  const scheduleSummary =
    enabled.length === 1 ? enabled[0].schedule : `${enabled[0].schedule} +${enabled.length - 1} more`;
  return { taskCount: rows.length, scheduleSummary };
}

export interface ConfigWriteDeps {
  /** `this.sql.bind(this)` in production (team.ts's own idiom). */
  sql: SqlTaggedTemplate;
  /** `() => this.internal_reconcileScheduledTasks()` in production - see
   *  the load-bearing call below. */
  reconcile: () => Promise<void>;
  now: () => string;
  genId: () => string;
}

// "A schedule should be able to do whatever a normal thinking agent can do"
// (closed Aug 2026, loosened from the original pause-only cut after the
// user pushed back on it): a scheduled/manually-triggered task run gets a
// real self-management toolset - pause, resume, reschedule itself, and spin
// up follow-up tasks - all auto-applied, no human confirmation, same as
// propose_config would be in a live chat turn. The one boundary that stays
// closed even here: none of this ever touches `agent_profile.instructions`
// or `.tools`/`.enabled_vendors` - only propose_config (chat-only, human-
// confirmed) can change what the agent believes or what it's allowed to
// call. That split is the actual security line KB §16 cares about: an
// attacker who gets content into whatever this task reads (a Sentry issue
// body, an email) could, at worst, mess with this agent's *own* schedule -
// pause it, reschedule it, add a spurious task - never grant itself a new
// tool, a new vendor connection, or rewrite what it's told to do. All of it
// is also hard-scoped to this one DO's own `agent_tasks` table by
// construction - there is no cross-agent or cross-team row to reach even if
// a `taskId` were manipulated, since `sql` never touches anything outside
// this agent's own storage.

export type TaskEnabledResult =
  | { ok: true; taskId: string; taskName: string }
  | { ok: false; error: string };

/**
 * Sets exactly one already-existing task row's `enabled` flag, then
 * reconciles - Global Constraint 6, same reasoning as applyConfigPatch
 * above: the row alone has zero effect on this DO's already-armed alarm
 * until something tells Think to re-read getScheduledTasks(). Idempotent
 * (setting the flag to what it already was is a no-op, not an error) - a
 * slow tool call racing a human's own toggle from the edit UI shouldn't
 * surface as a failure.
 */
export async function setTaskEnabledById(
  deps: Pick<ConfigWriteDeps, "sql" | "reconcile" | "now">,
  taskId: string,
  enabled: boolean,
): Promise<TaskEnabledResult> {
  const rows = deps.sql<AgentTaskRow>`SELECT * FROM agent_tasks WHERE id = ${taskId}`;
  const row = rows[0];
  if (!row) return { ok: false, error: "task not found" };
  if (!!row.enabled === enabled) return { ok: true, taskId, taskName: row.name };
  deps.sql`UPDATE agent_tasks SET enabled = ${enabled ? 1 : 0}, updated_at = ${deps.now()} WHERE id = ${taskId}`;
  await deps.reconcile();
  return { ok: true, taskId, taskName: row.name };
}

export function pauseTaskById(
  deps: Pick<ConfigWriteDeps, "sql" | "reconcile" | "now">,
  taskId: string,
): Promise<TaskEnabledResult> {
  return setTaskEnabledById(deps, taskId, false);
}

// The other direction - lets, e.g., a follow-up task created by
// createFollowupTask below turn a since-paused task back on (a human can
// always do the same from the edit UI; this just lets the agent do it for
// itself on its own timeline, per the whole point of this loosening).
export function resumeTaskById(
  deps: Pick<ConfigWriteDeps, "sql" | "reconcile" | "now">,
  taskId: string,
): Promise<TaskEnabledResult> {
  return setTaskEnabledById(deps, taskId, true);
}

export type RescheduleTaskResult =
  | { ok: true; taskId: string; taskName: string; schedule: string; timezone: string }
  | { ok: false; error: string };

/** Changes one already-existing task's own schedule/timezone (e.g. "check
 *  more often now" / "back off after a quiet period") - validated against
 *  Think's DSL the same way a human's PATCH already is (validateSchedule),
 *  then reconciled, same Global Constraint 6 reasoning as every other write
 *  in this file. */
export async function rescheduleTaskById(
  deps: Pick<ConfigWriteDeps, "sql" | "reconcile" | "now">,
  taskId: string,
  schedule: string,
  timezone?: string,
): Promise<RescheduleTaskResult> {
  const scheduleResult = validateSchedule(schedule);
  if (!scheduleResult.ok) return { ok: false, error: scheduleResult.error };
  const rows = deps.sql<AgentTaskRow>`SELECT * FROM agent_tasks WHERE id = ${taskId}`;
  const row = rows[0];
  if (!row) return { ok: false, error: "task not found" };
  const nextTimezone = timezone?.trim() || row.timezone;
  deps.sql`
    UPDATE agent_tasks SET schedule = ${schedule}, timezone = ${nextTimezone}, updated_at = ${deps.now()}
    WHERE id = ${taskId}
  `;
  await deps.reconcile();
  return { ok: true, taskId, taskName: row.name, schedule, timezone: nextTimezone };
}

export interface FollowupTaskInput {
  name: string;
  schedule: string;
  timezone?: string;
  prompt: string;
  /** Defaults to true - a follow-up task usually exists to actually run. */
  enabled?: boolean;
}

export type CreateFollowupTaskResult =
  | { ok: true; taskId: string; taskName: string }
  | { ok: false; error: string };

/** Creates one brand-new task row - e.g. a one-off "check back in an hour"
 *  or a new recurring watch this run decided is needed. `tools` is always
 *  NULL (inherits `agent_profile.tools` unchanged) - never settable here,
 *  the one place this whole self-management surface still can't reach (see
 *  this section's own header comment). */
export async function createFollowupTask(
  deps: ConfigWriteDeps,
  input: FollowupTaskInput,
): Promise<CreateFollowupTaskResult> {
  const name = input.name?.trim();
  if (!name) return { ok: false, error: "name is required" };
  const prompt = input.prompt?.trim();
  if (!prompt) return { ok: false, error: "prompt is required" };
  const scheduleResult = validateSchedule(input.schedule);
  if (!scheduleResult.ok) return { ok: false, error: scheduleResult.error };
  const timezone = input.timezone?.trim() || "UTC";
  // The same ceiling the replace path enforces, counted rather than passed:
  // this path adds one row to whatever is already there, so the list length
  // is not in the caller's hands and has to be read. See MAX_AGENT_TASKS for
  // why a tool-reachable insert is the write path that most needs this.
  const existing = deps.sql<{ n: number }>`SELECT COUNT(*) AS n FROM agent_tasks`[0];
  if ((existing?.n ?? 0) >= MAX_AGENT_TASKS) {
    return {
      ok: false,
      error: `This agent already has ${MAX_AGENT_TASKS} scheduled tasks, which is the maximum. Remove one first.`,
    };
  }
  const now = deps.now();
  const id = deps.genId();
  deps.sql`
    INSERT INTO agent_tasks
      (id, name, schedule, timezone, prompt, tools, enabled, last_run_at, last_run_status, created_at, updated_at)
    VALUES
      (${id}, ${name}, ${input.schedule}, ${timezone}, ${prompt}, NULL, ${input.enabled === false ? 0 : 1},
       NULL, NULL, ${now}, ${now})
  `;
  await deps.reconcile();
  return { ok: true, taskId: id, taskName: name };
}

export type ApplyConfigPatchResult =
  | {
      ok: true;
      taskCount: number;
      scheduleSummary: string | null;
      // Derived here rather than by the caller because this is the one place
      // that knows the instructions were just rewritten - see agentPurpose.
      purpose: string | null;
      changeSummary: string | null;
    }
  | { ok: false; error: string };

/**
 * The write path: validate -> write `agent_profile` (if patched) -> replace
 * `agent_tasks` (if patched) -> reconcile -> summarize. Nothing is written at
 * all if validation fails (brief: "do not partially write").
 *
 * The `deps.reconcile()` call is Global Constraint 6, and it is THE
 * load-bearing line in this whole task: per the Think SDK docs,
 * `getScheduledTasks()`'s declarative return value is only reconciled
 * against the DO's actual armed alarm automatically on DO startup
 * (Think's `onStart` -> `_reconcileDeclaredScheduledTasks()` -
 * confirmed by reading node_modules/@cloudflare/think's `startThink()`,
 * same citation server.ts's `registerAndTouchAgent` comment already relies
 * on). A `agent_tasks` write against a DO that is already live and running
 * - which is the common case here, since this is an HTTP PATCH hitting a
 * DO that a team is presumably already chatting with - has *zero* effect on
 * that DO's already-scheduled alarm unless something explicitly asks Think
 * to re-read `getScheduledTasks()` and re-arm. That "something" is this
 * call. Skipping it (or calling it before the write, not after) would leave
 * the row changed in storage while the agent keeps running on its old
 * schedule until its next unrelated cold start - a silent, hard-to-notice
 * bug this comment exists to make impossible to reintroduce by accident.
 *
 * Only actually called when `tasks` was part of the patch - a
 * profile-only patch (instructions/tools) doesn't touch `agent_tasks` at
 * all, so there is nothing for the scheduler to reconcile.
 */
export async function applyConfigPatch(
  deps: ConfigWriteDeps,
  agentName: string,
  patch: ConfigPatchBody,
): Promise<ApplyConfigPatchResult> {
  const validation = validateConfigPatch(patch);
  if (!validation.ok) return validation;

  const changeParts: string[] = [];

  if (patch.profile) {
    const current = getAgentProfileRow(deps.sql);
    const next = mergeProfilePatch(current, patch.profile, agentName, deps.now());
    changeParts.push(...diffProfile(current, next));
    writeAgentProfile(deps.sql, next);
  }

  if (patch.tasks) {
    const existing = getAgentTaskRows(deps.sql);
    const rows = buildReplacementTaskRows(existing, patch.tasks, deps.now(), deps.genId);
    changeParts.push(...diffTasks(existing, rows));
    replaceAgentTasks(deps.sql, rows);
    // Global Constraint 6 - see this function's own doc comment above.
    await deps.reconcile();
  }

  return {
    ok: true,
    ...summarizeTasks(getAgentTaskRows(deps.sql)),
    // Re-read rather than taken from `next` above: a patch that touched only
    // `tasks` never built one, and the registry still wants the current
    // purpose rather than null.
    purpose: agentPurpose(getAgentProfileRow(deps.sql)?.instructions),
    changeSummary: changeParts.length > 0 ? changeParts.join("; ") : null,
  };
}
