import type { TeamAgentRow } from "./team-agents";
import type { AgentInstanceRow } from "./agent-instances";

// Task 4 of the onboarding redesign (see .superpowers/sdd/onboarding-redesign-tasks):
// the one place that tears an agent down, plus the pure "is this teardown
// allowed" decisions its routes delegate to (same idiom as agent-naming.ts's
// planAgentCreation for Task 3).
//
// Why this is its own module rather than three functions inlined in
// server.ts: this repo's vitest setup has no @cloudflare/vitest-pool-workers
// (see agent-profile.ts / team-agents.ts headers for the same gap), so
// nothing that touches a real `Env`/`getAgentByName` is reachable from a
// test. Everything here is parameterized on the two narrow structural
// interfaces below, which a real `DurableObjectStub<TeamDO>` and
// `DurableObjectStub<StrandedAgent>` satisfy - so the ordering that actually
// matters (mark -> archive -> destroy -> remove, and *stopping* partway) is
// exercised by agent-destroy.test.ts against the real team_agents CRUD
// (node:sqlite) plus fake DO stubs, instead of being untestable route body.
//
// The safety property this whole module exists to hold:
//
//   A `team_agents` row is deleted ONLY after that agent's Durable Object has
//   been archived and its destroy() RPC has resolved without throwing.
//
// The failure mode it is defending against is a row that disappears while its
// DO is still alive: an orphaned, still-billing Durable Object that still
// holds credentials, with no record of its existence anywhere. A row stuck in
// 'destroying' is the *correct* outcome of any failure here - visible,
// listable, and retriable (see planRetryDestroy) - never a silent delete.
//
// End-user auth (14 Sep 2026) extends this property from "the one owner DO"
// to "every DO this definition has": a definition can now have more than one
// Durable Object (agent-instance.ts), and `team_agents`' row must not
// disappear while ANY of them - owner or end-user instance - is still alive.
// See the `instances` step in destroyRegisteredAgent below.

/** The primary agent's fixed DO-name segment (`${teamId}:agent_default`),
 *  hardcoded in server.ts's chat/approvals/debug routes since Day 1. Note
 *  that agent-naming.ts's `slugify` maps every non-`[a-z0-9]` run to `-`, so
 *  a user-created agent can never be named `agent_default` (underscore) -
 *  this name is effectively reserved. */
export const PRIMARY_AGENT_NAME = "agent_default";

/** The bits of a `DurableObjectStub<StrandedAgent>` a teardown needs. */
export interface DestroyableAgentStub {
  archiveToR2(): Promise<string>;
  destroy(): Promise<void>;
}

/** The bits of a `DurableObjectStub<TeamDO>` a teardown needs (Task 2's
 *  registry RPCs, plus end-user auth's instance registry read). */
export interface TeamAgentRegistry {
  listAgents(): Promise<TeamAgentRow[]>;
  markAgentDestroying(name: string): Promise<void>;
  removeAgent(name: string): Promise<void>;
  /** End-user auth (14 Sep 2026): which instances exist for this definition,
   *  so teardown can destroy every one of them, not just the owner - team.ts's
   *  `listInstancesForDefinition`. */
  listInstancesForDefinition(definitionName: string): Promise<AgentInstanceRow[]>;
}

export interface DestroyDeps {
  team: TeamAgentRegistry;
  /** `getAgentByName(env.StrandedAgent, `${teamId}:${name}`)` in production. */
  getAgentStub: (name: string) => Promise<DestroyableAgentStub>;
  /** End-user auth (14 Sep 2026): resolves a stub from a full, already-
   *  composed instance key (`agent-instance.ts`'s `instanceKeyFor` output),
   *  not a bare definition name - `getAgentByName(env.StrandedAgent,
   *  instanceKey)` in production. A non-owner instance's DO id is never
   *  `${teamId}:${name}`, so `getAgentStub` above can't address it. */
  getInstanceStub: (instanceKey: string) => Promise<DestroyableAgentStub>;
}

/** Which step failed, for the operator/UI - `mark`/`remove` are registry
 *  writes, `archive`/`destroy`/`instances` are Durable Object RPCs (the
 *  owner's own, or - for `instances` - one or more of its end-user
 *  instances'). */
export type DestroyStep = "mark" | "archive" | "destroy" | "instances" | "remove";

export type DestroyAgentResult =
  | { ok: true; name: string; archiveKey: string }
  | { ok: false; name: string; failedStep: DestroyStep; error: string };

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * The teardown sequence. The order is the whole point and none of it may be
 * reordered or skipped:
 *
 *   1. `markAgentDestroying(name)` - first, before anything irreversible, so
 *      an interrupted teardown (isolate eviction, a thrown RPC, a Worker
 *      redeploy mid-flight) still leaves a durable record that this agent is
 *      half-torn-down.
 *   2. `archiveToR2()` - KB §9c.5: "this.destroy() is permanent. Archive to
 *      R2 first." This calls the agent DO's own existing archive method (the
 *      same one today's /api/team/offboard/archive route calls) - there is
 *      deliberately no second archive implementation.
 *   3. `destroy()` - the Agents SDK's own inherited destroy(): drops its
 *      internal tables, deletes the alarm, `storage.deleteAll()`, then aborts
 *      the isolate (confirmed by reading node_modules/agents' `async
 *      destroy()`). Treated as confirmed only if the RPC resolves without
 *      throwing.
 *   4. Every OTHER instance of this definition (end-user auth, 14 Sep 2026) -
 *      `listInstancesForDefinition` + the same archive/destroy sequence as
 *      step 2/3, one instance at a time. A stuck instance does not stop the
 *      others from being attempted, but blocks step 5 if any remain undone.
 *   5. `removeAgent(name)` - only now, with every instance confirmed
 *      destroyed, is the row allowed to disappear.
 *
 * A failure at any step returns `ok: false` and leaves the row in
 * 'destroying'. It never throws: both callers (single-agent delete and team
 * offboarding) need to keep going / report rather than unwind, and a thrown
 * error out of here would be far easier to accidentally swallow at a call
 * site than a returned result.
 *
 * Idempotent by construction, which is what makes `retry-destroy` safe:
 *   - re-marking an already-'destroying' row is an UPDATE to the same value;
 *   - re-archiving writes a *second*, timestamp-keyed R2 object (archiveToR2
 *     keys on `new Date().toISOString()`) - wasteful, never destructive, and
 *     never an error;
 *   - re-destroying runs `DROP TABLE IF EXISTS` + `deleteAll()` against an
 *     already-empty DO, which is a no-op, not an "already destroyed" error;
 *   - re-removing a row that is already gone is a DELETE matching zero rows
 *     (team-agents.ts documents exactly that).
 *
 * Known, accepted cost of that retry path: resolving the stub for step 2/3
 * *recreates* the (empty) Durable Object, and Think's onStart re-seeds a
 * default `agent_tasks` row and reschedules its alarm - so a retry briefly
 * resurrects the agent before destroying it again. That is why nothing here
 * ever "probes" a destroyed DO to confirm it is gone: a probe would resurrect
 * a live, scheduled, billing agent as a side effect of checking that it is
 * dead. Confirmation is the destroy() RPC resolving, nothing else.
 */
export async function destroyRegisteredAgent(
  deps: DestroyDeps,
  name: string,
): Promise<DestroyAgentResult> {
  try {
    await deps.team.markAgentDestroying(name);
  } catch (e) {
    // Nothing irreversible has happened yet - refuse to continue rather than
    // destroy a DO whose row still says 'active'.
    console.error("[destroy] mark failed", { name, error: errorText(e) });
    return { ok: false, name, failedStep: "mark", error: errorText(e) };
  }

  let agent: DestroyableAgentStub;
  let archiveKey: string;
  try {
    // Resolved once and reused for both RPCs below, so archive and destroy
    // can never end up addressing two different instances.
    agent = await deps.getAgentStub(name);
    archiveKey = await agent.archiveToR2();
  } catch (e) {
    // Live-caught 2026-08-28: this whole function deliberately never throws
    // (see the module comment above), which also meant a genuine failure
    // here was completely silent - four straight retry-destroy attempts on
    // one agent all 500'd with no way to tell why from Cloudflare's logs,
    // since only the route's own generic "POST .../retry-destroy" access
    // log line was captured. Logging the real error at each step doesn't
    // change the return-not-throw contract, just makes a stuck row
    // diagnosable instead of a guessing game.
    console.error("[destroy] archive failed", { name, error: errorText(e) });
    return { ok: false, name, failedStep: "archive", error: errorText(e) };
  }

  try {
    await agent.destroy();
  } catch (e) {
    // Live-caught 2026-08-28, confirmed by reading node_modules/agents'
    // own destroy() (Agent base class): it does every real teardown step
    // synchronously (drop tables, delete alarm, storage.deleteAll(),
    // dispose), THEN calls `this.ctx.abort("destroyed")` via a deferred
    // `setTimeout(fn, 0)` - not inline. That abort can interrupt the RPC
    // response back to this caller before it's fully delivered, so
    // `await agent.destroy()` throws with message exactly "destroyed" even
    // though the teardown already succeeded - a false failure signal, not a
    // real one. Four straight retry-destroy attempts on one real stuck
    // agent all hit exactly this, confirmed live: identical "destroyed"
    // error every time, nothing else. Treated as success (falls through to
    // remove()) rather than failure - the alternative is retry-destroy
    // never converging for this case no matter how many times it's run,
    // since the DO really is already gone.
    const message = errorText(e);
    if (message !== "destroyed") {
      console.error("[destroy] destroy() failed", { name, error: message });
      return { ok: false, name, failedStep: "destroy", error: message };
    }
  }

  // End-user auth (14 Sep 2026): the owner instance above is one of
  // potentially several Durable Objects this definition has. Every one of
  // them has to be confirmed destroyed before the registry row disappears -
  // same safety property this whole module exists to hold, just extended
  // from "the one owner DO" to "every DO this definition has." Today this is
  // almost always an empty list (nothing mints an end-user instance for most
  // definitions), so the common case pays one extra registry read and
  // nothing else.
  let instances: AgentInstanceRow[];
  try {
    instances = await deps.team.listInstancesForDefinition(name);
  } catch (e) {
    console.error("[destroy] listing instances failed", { name, error: errorText(e) });
    return { ok: false, name, failedStep: "instances", error: errorText(e) };
  }
  const instanceFailures: string[] = [];
  for (const instance of instances) {
    if (instance.end_user_id === null) continue; // the owner - already destroyed above
    try {
      const instanceAgent = await deps.getInstanceStub(instance.instance_key);
      await instanceAgent.archiveToR2();
      await instanceAgent.destroy();
    } catch (e) {
      // Same "destroyed" abort-race false failure as the owner's destroy()
      // above - identical root cause, identical fix.
      const message = errorText(e);
      if (message === "destroyed") continue;
      console.error("[destroy] end-user instance destroy failed", {
        name,
        instanceKey: instance.instance_key,
        error: message,
      });
      instanceFailures.push(`${instance.instance_key}: ${message}`);
      // Deliberately does not stop the loop: one stuck instance must not
      // prevent every other instance of this definition from being torn
      // down. Whether the definition's own row can be removed is decided
      // once, after every instance has been attempted.
    }
  }
  if (instanceFailures.length > 0) {
    return {
      ok: false,
      name,
      failedStep: "instances",
      error: `${instanceFailures.length} of ${instances.length - 1} end-user instance(s) failed to destroy: ${instanceFailures.join("; ")}`,
    };
  }

  try {
    await deps.team.removeAgent(name);
  } catch (e) {
    // The DO is gone but the row survives in 'destroying'. That is the safe
    // direction of failure (a visible, retriable record of something that no
    // longer exists) rather than the dangerous one, and a retry converges.
    console.error("[destroy] remove failed (DO already gone)", { name, error: errorText(e) });
    return { ok: false, name, failedStep: "remove", error: errorText(e) };
  }

  return { ok: true, name, archiveKey };
}

export interface OffboardDestroyReport {
  results: DestroyAgentResult[];
  /** Rows that were already 'destroying' when offboarding started, so this
   *  pass deliberately did not re-drive them. */
  skipped: string[];
  /** Registry rows still present after the pass - i.e. every agent whose DO
   *  is not confirmed destroyed. MUST be empty before the caller destroys the
   *  Team DO itself. */
  remaining: TeamAgentRow[];
}

/**
 * The team-offboarding pass: iterate the *real registry* rather than a
 * hardcoded name list, so an agent created after Day 1 can never survive its
 * team's offboarding as an orphan.
 *
 * `destroyOne` is injected rather than taking `DestroyDeps` directly so the
 * offboard route can literally call the same `destroyAgent(env, teamId,
 * name)` entry point the single-agent delete route uses.
 *
 * Rows already in 'destroying' are skipped, not re-driven: a concurrent
 * teardown may be in flight against that exact DO, and re-entering the
 * sequence underneath it buys nothing. They still show up in `remaining`,
 * which is what stops offboarding short - see the route.
 */
export async function destroyAllTeamAgents(
  team: TeamAgentRegistry,
  destroyOne: (name: string) => Promise<DestroyAgentResult>,
): Promise<OffboardDestroyReport> {
  const results: DestroyAgentResult[] = [];
  const skipped: string[] = [];
  for (const a of await team.listAgents()) {
    if (a.status !== "destroying") {
      results.push(await destroyOne(a.name));
    } else {
      skipped.push(a.name);
    }
  }
  // Re-read rather than deriving from `results`: the registry is the single
  // source of truth for "does a record of a live DO still exist", and this
  // read is what the caller gates `team.destroy()` on.
  return { results, skipped, remaining: await team.listAgents() };
}

export type AgentTeardownPlan =
  | { ok: true; row: TeamAgentRow }
  | { ok: false; status: number; error: string };

/**
 * DELETE /api/team/agent/:name. Role gating happens one layer up in
 * server.ts, before this is called.
 *
 * The primary agent is rejected outright: it is the agent every chat,
 * approval and MCP route in server.ts addresses by its fixed name, so
 * deleting it individually would leave a team logged in to a product with no
 * agent behind it. It is removable only by offboarding the whole team.
 */
export function planAgentDeletion(
  agents: readonly TeamAgentRow[],
  name: string,
): AgentTeardownPlan {
  const row = agents.find((a) => a.name === name);
  if (!row) {
    return { ok: false, status: 404, error: `No agent named '${name}' in this team.` };
  }
  if (row.is_primary === 1) {
    return {
      ok: false,
      status: 400,
      error:
        "The primary agent can't be deleted on its own - it is removed by offboarding the whole team.",
    };
  }
  return { ok: true, row };
}

/**
 * POST /api/team/agent/:name/retry-destroy - the affordance for a row left
 * stuck in 'destroying' by a failed teardown.
 *
 * Deliberately has NO primary-agent guard, unlike planAgentDeletion: team
 * offboarding tears the primary agent down too, so a teardown that fails
 * partway through leaves the *primary* row stuck. Guarding it here would make
 * that state unrecoverable, which is the exact opposite of this route's job.
 * The guard that matters here is the status check - retry only re-drives a
 * teardown that is already in progress, it never starts one.
 */
export function planRetryDestroy(
  agents: readonly TeamAgentRow[],
  name: string,
): AgentTeardownPlan {
  const row = agents.find((a) => a.name === name);
  if (!row) {
    return { ok: false, status: 404, error: `No agent named '${name}' in this team.` };
  }
  if (row.status !== "destroying") {
    return {
      ok: false,
      status: 409,
      error: `Agent '${name}' isn't mid-destroy (status: ${row.status}) - use DELETE /api/team/agent/${name}.`,
    };
  }
  return { ok: true, row };
}

/**
 * True when this team has no registry row for its primary agent.
 *
 * Every team created before Task 8 has an `agent_default` Durable Object -
 * server.ts addressed it by that fixed name since Day 1 - but nothing
 * registers it in `team_agents`. Offboarding iterates the registry instead of
 * the old hardcoded `TEAM_AGENT_NAMES = ["agent_default"]`, so for those teams
 * a purely registry-driven loop would walk straight past the one agent DO that
 * definitely exists and orphan it. The offboarding routes therefore backfill
 * the row first (server.ts's ensurePrimaryAgentRegistered) so the registry
 * describes reality before anything is destroyed.
 *
 * ASKS ABOUT THE FLAG, NOT THE NAME (15 Sep 2026). This used to be
 * `!agents.some((a) => a.name === PRIMARY_AGENT_NAME)`, which was the same
 * question only while every team's primary was literally called
 * `agent_default`. A builder now names their primary agent during onboarding
 * (it is what the public URL says), so on a team whose primary is `triage`
 * the old form answered "no primary registered" about a team that plainly had
 * one - and its two callers would have gone on to REGISTER A SECOND,
 * `agent_default`-named agent alongside it, taking a plan slot, appearing in
 * the switcher and owning a Durable Object nobody asked for.
 *
 * `is_primary` has been a real column on `team_agents` since the registry
 * existed, so this is the question that was always meant. For a legacy team
 * the answer is unchanged: no rows at all means no primary row either.
 */
export function needsPrimaryBackfill(agents: readonly TeamAgentRow[]): boolean {
  return !agents.some((a) => a.is_primary === 1);
}
