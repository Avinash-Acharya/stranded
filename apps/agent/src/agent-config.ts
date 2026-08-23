import {
  type AgentProfileRow,
  type AgentTaskRow,
  DEFAULT_ENABLED_VENDOR_IDS,
  DEFAULT_PROFILE_TOOL_IDS,
  TOOL_CATALOG_ENTRIES,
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
  }

  if (patch.tasks !== undefined) {
    if (!Array.isArray(patch.tasks)) {
      return { ok: false, error: "tasks must be an array" };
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

export function writeAgentProfile(sql: SqlTaggedTemplate, row: AgentProfileRow): void {
  sql`
    INSERT INTO agent_profile (id, name, instructions, tools, enabled_vendors, model_override, updated_at)
    VALUES (1, ${row.name}, ${row.instructions}, ${row.tools}, ${row.enabled_vendors}, ${row.model_override}, ${row.updated_at})
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      instructions = excluded.instructions,
      tools = excluded.tools,
      enabled_vendors = excluded.enabled_vendors,
      model_override = excluded.model_override,
      updated_at = excluded.updated_at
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
  current: AgentProfileRow | null,
  patch: AgentProfilePatch,
  agentName: string,
  now: string,
): AgentProfileRow {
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
  };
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

export type ApplyConfigPatchResult =
  | { ok: true; taskCount: number; scheduleSummary: string | null }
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

  if (patch.profile) {
    const current = getAgentProfileRow(deps.sql);
    writeAgentProfile(deps.sql, mergeProfilePatch(current, patch.profile, agentName, deps.now()));
  }

  if (patch.tasks) {
    const existing = getAgentTaskRows(deps.sql);
    const rows = buildReplacementTaskRows(existing, patch.tasks, deps.now(), deps.genId);
    replaceAgentTasks(deps.sql, rows);
    // Global Constraint 6 - see this function's own doc comment above.
    await deps.reconcile();
  }

  return { ok: true, ...summarizeTasks(getAgentTaskRows(deps.sql)) };
}
