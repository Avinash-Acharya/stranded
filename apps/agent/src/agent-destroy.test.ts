import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { planAgentCreation } from "./agent-naming";
import {
  type DestroyDeps,
  destroyAllTeamAgents,
  destroyRegisteredAgent,
  needsPrimaryBackfill,
  planAgentDeletion,
  planRetryDestroy,
  PRIMARY_AGENT_NAME,
} from "./agent-destroy";
import {
  listAgents,
  markAgentDestroying,
  registerAgent,
  removeAgent,
  type SqlTaggedTemplate,
  type TeamAgentRow,
} from "./team-agents";
import {
  type AgentInstanceRow,
  listInstances,
  registerInstance,
} from "./agent-instances";
import { instanceKeyFor, ownerInstance } from "./agent-instance";

// Task 4 of the onboarding redesign - the plan's required GATE.
//
// What is real in here and what is a fake, stated up front because the whole
// value of this file depends on it:
//
//   REAL: agent-destroy.ts's teardown sequence and offboarding loop; Task 2's
//         team_agents CRUD, running against a real embedded SQLite
//         (node:sqlite) with team.ts's actual DDL; Task 3's planAgentCreation
//         (so the three extra agents are named exactly the way the real
//         POST /api/team/agent route names them).
//   FAKE: the Durable Object stubs and R2. This repo has no
//         @cloudflare/vitest-pool-workers (see the header comments on
//         agent-profile.ts / team-agents.ts), so no real DO can be started
//         from a test here. FakeWorld below models the parts of real DO
//         semantics this task turns on, taken from reading
//         node_modules/agents' own `async destroy()`:
//           - destroy() drops the internal tables, deletes the alarm and
//             calls storage.deleteAll(), so a destroyed DO's state is gone;
//           - a DO *id* stays addressable forever, so addressing it again
//             after a destroy yields a fresh, empty instance rather than the
//             old one (FakeWorld.address models exactly that, and counts it
//             as a "resurrection").
//         What this therefore CANNOT prove is the workerd-level behaviour of
//         a real destroy() RPC (e.g. whether its trailing ctx.abort() can
//         make the caller's await reject). See the task report.

interface FakeDoEvent {
  step: "archive" | "destroy";
  id: string;
}

class FakeAgentDo {
  /** Stand-in for this DO's stored state (agent_profile/agent_tasks rows,
   *  MCP connections, approvals...). A DO recreated after a destroy comes
   *  back with none. */
  rows: string[];

  constructor(
    readonly id: string,
    private readonly world: FakeWorld,
    seeded: boolean,
  ) {
    this.rows = seeded ? ["agent_profile", "agent_tasks", "agent_meta"] : [];
  }

  async archiveToR2(): Promise<string> {
    if (this.world.failArchiveFor.has(this.id)) throw new Error(`R2 put failed for ${this.id}`);
    this.world.events.push({ step: "archive", id: this.id });
    const key = `agent-archives/${this.id}/${this.world.clock++}.json`;
    this.world.r2Keys.push(key);
    return key;
  }

  async destroy(): Promise<void> {
    if (this.world.failDestroyFor.has(this.id)) throw new Error(`destroy RPC failed for ${this.id}`);
    this.world.events.push({ step: "destroy", id: this.id });
    this.rows = [];
    this.world.destroyedIds.push(this.id);
    this.world.instances.delete(this.id);
    // Live-caught 2026-08-28: node_modules/agents' real destroy() completes
    // every one of the steps above synchronously, THEN fires
    // `this.ctx.abort("destroyed")` via a deferred setTimeout - not inline.
    // That can interrupt the RPC response before it reaches the caller, so
    // `await agent.destroy()` throws with message exactly "destroyed" even
    // though teardown (modeled by everything above this line) genuinely
    // succeeded. Models that specific false-failure, distinct from
    // failDestroyFor's real failure (which must NOT reach the lines above).
    if (this.world.abortRaceFor.has(this.id)) throw new Error("destroyed");
  }
}

class FakeWorld {
  /** Only DOs that currently exist with state. A destroyed id is removed. */
  readonly instances = new Map<string, FakeAgentDo>();
  readonly destroyedIds: string[] = [];
  readonly r2Keys: string[] = [];
  readonly events: FakeDoEvent[] = [];
  readonly failArchiveFor = new Set<string>();
  readonly failDestroyFor = new Set<string>();
  readonly abortRaceFor = new Set<string>();
  resurrections = 0;
  clock = 1;

  /** What creating an agent does: touch its DO so it exists with state. */
  create(id: string): FakeAgentDo {
    const agent = new FakeAgentDo(id, this, true);
    this.instances.set(id, agent);
    return agent;
  }

  /** Production's `getAgentByName` - always resolves. An id that was
   *  destroyed comes back as a brand-new empty instance, which is a
   *  resurrection, not a survival. */
  async address(id: string): Promise<FakeAgentDo> {
    const existing = this.instances.get(id);
    if (existing) return existing;
    this.resurrections++;
    const fresh = new FakeAgentDo(id, this, false);
    this.instances.set(id, fresh);
    return fresh;
  }

  /** Test-only inspection that does NOT create anything - "is there still a
   *  DO carrying this agent's data?" */
  peek(id: string): FakeAgentDo | null {
    return this.instances.get(id) ?? null;
  }
}

// Same fake `this.sql` as team-agents.test.ts (duplicated rather than shared:
// each test file stays readable on its own, and this is a test-local stand-in
// for a DO API, not production code). Backed by real SQLite so the registry
// under test is the real one.
function fakeSql(db: DatabaseSync): SqlTaggedTemplate {
  return <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: (string | number | boolean | null)[]
  ): T[] => {
    let text = strings[0];
    for (let i = 0; i < values.length; i++) text += "?" + strings[i + 1];
    const bound = values.map((v) => (typeof v === "boolean" ? (v ? 1 : 0) : v));
    const stmt = db.prepare(text);
    if (/^\s*select/i.test(text)) return stmt.all(...bound) as T[];
    stmt.run(...bound);
    return [] as T[];
  };
}

// Same DDL as team.ts's ensureReady() (kept literally in sync there, exactly
// as team-agents.test.ts documents).
function makeRegistryDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE team_agents (
      name             TEXT PRIMARY KEY,
      display_name     TEXT NOT NULL,
      is_primary       INTEGER NOT NULL DEFAULT 0,
      status           TEXT NOT NULL DEFAULT 'active',
      task_count       INTEGER NOT NULL DEFAULT 0,
      schedule_summary TEXT,
      current_stage    TEXT,
      purpose          TEXT,
      created_by       TEXT NOT NULL,
      created_at       TEXT NOT NULL,
      updated_at       TEXT NOT NULL,
      category         TEXT,
      description      TEXT,
      pricing_note     TEXT,
      suspended_at     TEXT,
      suspended_reason TEXT,
      end_user_mcp     INTEGER NOT NULL DEFAULT 0,
      metered          INTEGER NOT NULL DEFAULT 0,
      end_user_schedules INTEGER NOT NULL DEFAULT 0,
      end_user_uploads INTEGER NOT NULL DEFAULT 0,
      end_user_install INTEGER NOT NULL DEFAULT 0,
        end_user_webhooks INTEGER NOT NULL DEFAULT 0
    )
  `);
  // Same DDL as team.ts's ensureReady() - end-user auth (14 Sep 2026).
  db.exec(`
    CREATE TABLE agent_instances (
      instance_key    TEXT PRIMARY KEY,
      definition_name TEXT NOT NULL,
      end_user_id     TEXT,
      created_at      TEXT NOT NULL
    )
  `);
  return db;
}

/** Stands in for `DurableObjectStub<TeamDO>`: async wrappers over the real
 *  team-agents.ts CRUD, plus switches for simulating a failed registry write. */
class FakeTeam {
  private readonly sql: SqlTaggedTemplate;
  failMark = false;
  failRemove = false;

  constructor(db: DatabaseSync) {
    this.sql = fakeSql(db);
  }

  async listAgents(): Promise<TeamAgentRow[]> {
    return listAgents(this.sql);
  }

  async markAgentDestroying(name: string): Promise<void> {
    if (this.failMark) throw new Error("Team DO unreachable");
    markAgentDestroying(this.sql, name);
  }

  async removeAgent(name: string): Promise<void> {
    if (this.failRemove) throw new Error("Team DO unreachable");
    removeAgent(this.sql, name);
  }

  // End-user auth (14 Sep 2026) - team.ts's listInstancesForDefinition,
  // against the same real agent_instances table.
  async listInstancesForDefinition(definitionName: string): Promise<AgentInstanceRow[]> {
    return listInstances(this.sql, definitionName);
  }

  // Not part of TeamAgentRegistry - the tests use it to set a team up the way
  // the real routes would.
  register(name: string, displayName: string, isPrimary: boolean): void {
    registerAgent(this.sql, name, displayName, isPrimary, "u_owner");
  }

  // Not part of TeamAgentRegistry either - registers an owner instance row
  // (mirroring team.ts's own registerAgent) plus one end-user instance for
  // the same definition, so a test can exercise teardown against more than
  // one Durable Object.
  registerEndUserInstance(definitionName: string, teamId: string, endUserId: string): string {
    registerInstance(
      this.sql,
      instanceKeyFor(ownerInstance(teamId, definitionName)),
      definitionName,
      null,
    );
    return this.registerAdditionalEndUserInstance(definitionName, teamId, endUserId);
  }

  // Same as above, minus the owner-row registration - for a test that wants
  // a SECOND end-user instance on a definition that already has one.
  registerAdditionalEndUserInstance(definitionName: string, teamId: string, endUserId: string): string {
    const instanceKey = `${teamId}:${definitionName}:u:${endUserId}`;
    registerInstance(this.sql, instanceKey, definitionName, endUserId);
    return instanceKey;
  }

  forceDestroying(name: string): void {
    markAgentDestroying(this.sql, name);
  }
}

interface Harness {
  team: FakeTeam;
  world: FakeWorld;
  deps: DestroyDeps;
  /** Mirrors server.ts's `destroyAgent(env, teamId, name)` wrapper. */
  destroyAgent: (name: string) => Promise<Awaited<ReturnType<typeof destroyRegisteredAgent>>>;
  doId: (name: string) => string;
}

const TEAM_ID = "team_gate";

function makeHarness(): Harness {
  const team = new FakeTeam(makeRegistryDb());
  const world = new FakeWorld();
  const doId = (name: string) => `${TEAM_ID}:${name}`;
  const deps: DestroyDeps = {
    team,
    getAgentStub: (name) => world.address(doId(name)),
    // End-user auth (14 Sep 2026): a full instance_key, not a bare name -
    // world.address handles either shape identically, same as production's
    // getAgentByName does.
    getInstanceStub: (instanceKey) => world.address(instanceKey),
  };
  return {
    team,
    world,
    deps,
    doId,
    destroyAgent: (name) => destroyRegisteredAgent(deps, name),
  };
}

/** The two things a route does before a teardown: the primary-row backfill
 *  (server.ts's ensurePrimaryAgentRegistered) and creating an agent the way
 *  Task 3's POST /api/team/agent route does. */
function backfillPrimary(h: Harness, agents: TeamAgentRow[]): void {
  if (!needsPrimaryBackfill(agents)) return;
  h.team.register(PRIMARY_AGENT_NAME, "Default Agent", true);
  h.world.create(h.doId(PRIMARY_AGENT_NAME));
}

async function createAgentLikeRoute(h: Harness, displayName: string): Promise<string> {
  const plan = planAgentCreation(await h.team.listAgents(), 10, displayName);
  if (!plan.ok) throw new Error(`unexpected creation rejection: ${plan.error}`);
  h.team.register(plan.name, plan.displayName, false);
  h.world.create(h.doId(plan.name));
  return plan.name;
}

function stepsFor(world: FakeWorld, id: string): string[] {
  return world.events.filter((e) => e.id === id).map((e) => e.step);
}

describe("destroyRegisteredAgent - the four-step sequence (Task 4)", () => {
  it("marks, archives, destroys, then removes - in that order", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));

    const result = await h.destroyAgent("analytics-bot");

    expect(result).toMatchObject({ ok: true, name: "analytics-bot" });
    expect(stepsFor(h.world, h.doId("analytics-bot"))).toEqual(["archive", "destroy"]);
    expect(h.world.r2Keys).toHaveLength(1);
    expect(h.world.destroyedIds).toEqual([h.doId("analytics-bot")]);
    expect(await h.team.listAgents()).toHaveLength(0);
  });

  it("archives BEFORE destroying (KB §9c.5 - destroy is permanent)", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));
    await h.destroyAgent("analytics-bot");
    expect(h.world.events.map((e) => e.step)).toEqual(["archive", "destroy"]);
  });

  it("marks the row 'destroying' before touching the DO at all", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));
    // Make the very first DO call fail: the row must already be 'destroying'.
    h.world.failArchiveFor.add(h.doId("analytics-bot"));

    await h.destroyAgent("analytics-bot");

    const rows = await h.team.listAgents();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("destroying");
  });

  it("a failed archive leaves the row in 'destroying' and never destroys the DO", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));
    h.world.failArchiveFor.add(h.doId("analytics-bot"));

    const result = await h.destroyAgent("analytics-bot");

    expect(result).toMatchObject({ ok: false, failedStep: "archive" });
    expect(h.world.destroyedIds).toEqual([]);
    // The DO is untouched and still holds its data - and there is still a row
    // saying so.
    expect(h.world.peek(h.doId("analytics-bot"))?.rows.length).toBeGreaterThan(0);
    const rows = await h.team.listAgents();
    expect(rows.map((r) => [r.name, r.status])).toEqual([["analytics-bot", "destroying"]]);
  });

  it("a failed destroy RPC leaves the row in 'destroying' - the row never outruns the DO", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));
    h.world.failDestroyFor.add(h.doId("analytics-bot"));

    const result = await h.destroyAgent("analytics-bot");

    expect(result).toMatchObject({ ok: false, failedStep: "destroy" });
    // Archived (that step succeeded), NOT destroyed, and still registered.
    expect(h.world.r2Keys).toHaveLength(1);
    expect(h.world.destroyedIds).toEqual([]);
    expect(h.world.peek(h.doId("analytics-bot"))).not.toBeNull();
    const rows = await h.team.listAgents();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("destroying");
  });

  // 2026-08-28: real production symptom - four straight retry-destroy
  // attempts on one real agent all returned the exact same error, "destroyed",
  // with the row never leaving 'destroying' no matter how many times it was
  // retried. Traced to node_modules/agents' own destroy() (see
  // FakeAgentDo.destroy's comment above) - this is the regression test for
  // treating that specific message as the success it actually is.
  it("a destroy() that throws exactly \"destroyed\" (the SDK's own abort-race) is treated as success, not failure", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));
    h.world.abortRaceFor.add(h.doId("analytics-bot"));

    const result = await h.destroyAgent("analytics-bot");

    expect(result).toMatchObject({ ok: true, name: "analytics-bot" });
    expect(h.world.destroyedIds).toEqual([h.doId("analytics-bot")]);
    expect(h.world.peek(h.doId("analytics-bot"))).toBeNull();
    expect(await h.team.listAgents()).toEqual([]);
  });

  it("a failed mark aborts before anything irreversible happens", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));
    h.team.failMark = true;

    const result = await h.destroyAgent("analytics-bot");

    expect(result).toMatchObject({ ok: false, failedStep: "mark" });
    expect(h.world.events).toEqual([]);
    expect(h.world.destroyedIds).toEqual([]);
    expect((await h.team.listAgents())[0].status).toBe("active");
  });

  it("a failed removeAgent keeps the (now stale) row rather than losing it silently", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));
    h.team.failRemove = true;

    const result = await h.destroyAgent("analytics-bot");

    expect(result).toMatchObject({ ok: false, failedStep: "remove" });
    expect(h.world.destroyedIds).toEqual([h.doId("analytics-bot")]);
    const rows = await h.team.listAgents();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("destroying");
  });

  it("is idempotent: running the whole sequence twice succeeds both times", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));

    expect((await h.destroyAgent("analytics-bot")).ok).toBe(true);
    const second = await h.destroyAgent("analytics-bot");

    expect(second.ok).toBe(true);
    // The second pass resurrected an empty DO and destroyed it again - the
    // known, documented cost of making retry safe.
    expect(h.world.resurrections).toBe(1);
    expect(h.world.destroyedIds).toHaveLength(2);
    expect(await h.team.listAgents()).toHaveLength(0);
    expect(h.world.peek(h.doId("analytics-bot"))).toBeNull();
  });
});

describe("destroyRegisteredAgent - end-user instances (14 Sep 2026)", () => {
  it("destroys the owner AND every end-user instance before removing the row", async () => {
    const h = makeHarness();
    h.team.register("support-bot", "Support Bot", false);
    h.world.create(h.doId("support-bot"));
    const instanceKey = h.team.registerEndUserInstance("support-bot", TEAM_ID, "eu_1");
    h.world.create(instanceKey);

    const result = await h.destroyAgent("support-bot");

    expect(result).toMatchObject({ ok: true, name: "support-bot" });
    expect(h.world.destroyedIds).toEqual(
      expect.arrayContaining([h.doId("support-bot"), instanceKey]),
    );
    expect(h.world.destroyedIds).toHaveLength(2);
    expect(await h.team.listAgents()).toHaveLength(0);
  });

  it("a failure on the end-user instance blocks the row removal without undoing the owner's destroy", async () => {
    const h = makeHarness();
    h.team.register("support-bot", "Support Bot", false);
    h.world.create(h.doId("support-bot"));
    const instanceKey = h.team.registerEndUserInstance("support-bot", TEAM_ID, "eu_1");
    h.world.create(instanceKey);
    h.world.failDestroyFor.add(instanceKey);

    const result = await h.destroyAgent("support-bot");

    expect(result).toMatchObject({ ok: false, failedStep: "instances" });
    // The owner's own DO is still confirmed destroyed - one instance's
    // failure never undoes work already done for a different instance.
    expect(h.world.destroyedIds).toEqual([h.doId("support-bot")]);
    // The row survives, in 'destroying' - never silently removed while the
    // end-user instance's DO is still alive.
    const rows = await h.team.listAgents();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("destroying");
  });

  it("one stuck instance does not stop other instances of the same definition from being torn down", async () => {
    const h = makeHarness();
    h.team.register("support-bot", "Support Bot", false);
    h.world.create(h.doId("support-bot"));
    const stuckKey = h.team.registerEndUserInstance("support-bot", TEAM_ID, "eu_stuck");
    h.world.create(stuckKey);
    h.world.failDestroyFor.add(stuckKey);
    const okKey = h.team.registerAdditionalEndUserInstance("support-bot", TEAM_ID, "eu_ok");
    h.world.create(okKey);

    const result = await h.destroyAgent("support-bot");

    expect(result).toMatchObject({ ok: false, failedStep: "instances" });
    // The stuck one is genuinely still alive; the other end-user instance
    // and the owner were both torn down regardless.
    expect(h.world.destroyedIds).toEqual(
      expect.arrayContaining([h.doId("support-bot"), okKey]),
    );
    expect(h.world.destroyedIds).not.toContain(stuckKey);
    expect(h.world.peek(stuckKey)).not.toBeNull();
  });

  it("a definition with no end-user instances tears down exactly like before (no behavior change)", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));

    const result = await h.destroyAgent("analytics-bot");

    expect(result).toMatchObject({ ok: true });
    expect(h.world.destroyedIds).toEqual([h.doId("analytics-bot")]);
  });
});

describe("retry-destroy for a row stuck in 'destroying' (Task 4)", () => {
  it("clears a row that was marked 'destroying' and then abandoned", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));
    // Simulate the interrupted teardown exactly as the brief asks: mark only,
    // nothing else. The DO is still fully alive.
    h.team.forceDestroying("analytics-bot");
    expect(h.world.peek(h.doId("analytics-bot"))?.rows.length).toBeGreaterThan(0);

    const plan = planRetryDestroy(await h.team.listAgents(), "analytics-bot");
    expect(plan.ok).toBe(true);
    const result = await h.destroyAgent("analytics-bot");

    expect(result.ok).toBe(true);
    expect(h.world.destroyedIds).toEqual([h.doId("analytics-bot")]);
    expect(h.world.peek(h.doId("analytics-bot"))).toBeNull();
    expect(await h.team.listAgents()).toHaveLength(0);
    // It really did archive before destroying on the retry too.
    expect(stepsFor(h.world, h.doId("analytics-bot"))).toEqual(["archive", "destroy"]);
  });

  it("clears a row stuck by a transient archive failure once R2 recovers", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    h.world.create(h.doId("analytics-bot"));
    h.world.failArchiveFor.add(h.doId("analytics-bot"));

    expect((await h.destroyAgent("analytics-bot")).ok).toBe(false);
    expect((await h.team.listAgents())[0].status).toBe("destroying");

    h.world.failArchiveFor.clear();
    const retry = await h.destroyAgent("analytics-bot");

    expect(retry.ok).toBe(true);
    expect(h.world.destroyedIds).toEqual([h.doId("analytics-bot")]);
    expect(await h.team.listAgents()).toHaveLength(0);
  });

  it("retry is allowed for a stuck PRIMARY row (offboarding tears that one down too)", () => {
    const rows: TeamAgentRow[] = [
      {
        name: PRIMARY_AGENT_NAME,
        display_name: "Default Agent",
        is_primary: 1,
        status: "destroying",
        task_count: 0,
        schedule_summary: null,
        current_stage: null,
        purpose: null,
        created_by: "u_owner",
        created_at: "2026-08-21T00:00:00.000Z",
        updated_at: "2026-08-21T00:00:00.000Z",
        category: null,
        description: null,
        pricing_note: null,
        suspended_at: null,
        suspended_reason: null,
        end_user_mcp: 0,
        metered: 0,
        end_user_schedules: 0,
        end_user_uploads: 0,
        end_user_install: 0,
      end_user_webhooks: 0,
      },
    ];
    expect(planRetryDestroy(rows, PRIMARY_AGENT_NAME).ok).toBe(true);
    // ...while a plain delete of the same row is still refused.
    expect(planAgentDeletion(rows, PRIMARY_AGENT_NAME)).toMatchObject({ ok: false, status: 400 });
  });

  it("refuses to retry a row that isn't mid-destroy, or one that doesn't exist", async () => {
    const h = makeHarness();
    h.team.register("analytics-bot", "Analytics Bot", false);
    const rows = await h.team.listAgents();
    expect(planRetryDestroy(rows, "analytics-bot")).toMatchObject({ ok: false, status: 409 });
    expect(planRetryDestroy(rows, "nope")).toMatchObject({ ok: false, status: 404 });
  });
});

describe("planAgentDeletion / needsPrimaryBackfill (Task 4)", () => {
  it("refuses to delete the primary agent, allows a non-primary one", async () => {
    const h = makeHarness();
    h.team.register(PRIMARY_AGENT_NAME, "Default Agent", true);
    h.team.register("analytics-bot", "Analytics Bot", false);
    const rows = await h.team.listAgents();

    expect(planAgentDeletion(rows, PRIMARY_AGENT_NAME)).toMatchObject({ ok: false, status: 400 });
    expect(planAgentDeletion(rows, "analytics-bot").ok).toBe(true);
    expect(planAgentDeletion(rows, "ghost")).toMatchObject({ ok: false, status: 404 });
  });

  it("needsPrimaryBackfill: true for a registry with no primary row, false once it's there", async () => {
    const h = makeHarness();
    expect(needsPrimaryBackfill(await h.team.listAgents())).toBe(true);
    h.team.register(PRIMARY_AGENT_NAME, "Default Agent", true);
    expect(needsPrimaryBackfill(await h.team.listAgents())).toBe(false);
  });
});

describe("destroyAllTeamAgents - offboarding (Task 4)", () => {
  it("destroys every registered agent, not a hardcoded one-entry list", async () => {
    const h = makeHarness();
    backfillPrimary(h, await h.team.listAgents());
    await createAgentLikeRoute(h, "Analytics Bot");
    await createAgentLikeRoute(h, "Release Notes");

    const report = await destroyAllTeamAgents(h.team, h.destroyAgent);

    expect(report.results.every((r) => r.ok)).toBe(true);
    expect(report.remaining).toEqual([]);
    expect(h.world.destroyedIds.sort()).toEqual(
      [
        h.doId(PRIMARY_AGENT_NAME),
        h.doId("analytics-bot"),
        h.doId("release-notes"),
      ].sort(),
    );
    expect(h.world.instances.size).toBe(0);
  });

  it("skips rows already in 'destroying' and reports them as remaining, so the caller can't destroy the Team DO on top of them", async () => {
    const h = makeHarness();
    backfillPrimary(h, await h.team.listAgents());
    await createAgentLikeRoute(h, "Analytics Bot");
    h.team.forceDestroying("analytics-bot");

    const report = await destroyAllTeamAgents(h.team, h.destroyAgent);

    expect(report.skipped).toEqual(["analytics-bot"]);
    expect(report.remaining.map((r) => r.name)).toEqual(["analytics-bot"]);
    // The skipped agent's DO is untouched and still holds data - which is
    // exactly why the route must not destroy the Team DO here.
    expect(h.world.peek(h.doId("analytics-bot"))?.rows.length).toBeGreaterThan(0);
    expect(h.world.destroyedIds).toEqual([h.doId(PRIMARY_AGENT_NAME)]);
  });

  it("a mid-loop failure leaves that agent's row behind (and offboarding incomplete)", async () => {
    const h = makeHarness();
    backfillPrimary(h, await h.team.listAgents());
    await createAgentLikeRoute(h, "Analytics Bot");
    h.world.failDestroyFor.add(h.doId("analytics-bot"));

    const report = await destroyAllTeamAgents(h.team, h.destroyAgent);

    expect(report.results.filter((r) => !r.ok)).toMatchObject([
      { name: "analytics-bot", failedStep: "destroy" },
    ]);
    expect(report.remaining.map((r) => [r.name, r.status])).toEqual([
      ["analytics-bot", "destroying"],
    ]);
    expect(h.world.peek(h.doId("analytics-bot"))).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// THE GATE. Run exactly as the plan describes: create a team, create three
// additional agents, delete one directly, then run team offboarding, and
// confirm all four agent DOs are destroyed - not merely absent from
// listAgents().
// ---------------------------------------------------------------------------
describe("GATE: three created agents + primary, one deleted directly, then full offboarding", () => {
  it("destroys all four DOs and leaves no registry row and no surviving instance", async () => {
    const h = makeHarness();

    // 1. A team, with its primary agent (backfilled the way both offboarding
    //    routes do it for teams created before Task 8).
    backfillPrimary(h, await h.team.listAgents());

    // 2. Three additional agents, created the way Task 3's route creates them.
    const created = [
      await createAgentLikeRoute(h, "Analytics Bot"),
      await createAgentLikeRoute(h, "Release Notes"),
      await createAgentLikeRoute(h, "On-call Triage"),
    ];
    expect(created).toEqual(["analytics-bot", "release-notes", "on-call-triage"]);

    const allFour = [PRIMARY_AGENT_NAME, ...created];
    expect((await h.team.listAgents()).map((r) => r.name)).toEqual(allFour);
    // All four DOs exist and hold state before anything is torn down.
    for (const name of allFour) {
      expect(h.world.peek(h.doId(name))?.rows.length).toBeGreaterThan(0);
    }

    // 3. Delete one directly - the DELETE /api/team/agent/:name path.
    const deletePlan = planAgentDeletion(await h.team.listAgents(), "release-notes");
    expect(deletePlan.ok).toBe(true);
    const deleted = await h.destroyAgent("release-notes");
    expect(deleted).toMatchObject({ ok: true, name: "release-notes" });
    expect((await h.team.listAgents()).map((r) => r.name)).toEqual([
      PRIMARY_AGENT_NAME,
      "analytics-bot",
      "on-call-triage",
    ]);

    // 4. Team offboarding over whatever is left in the registry.
    const report = await destroyAllTeamAgents(h.team, h.destroyAgent);
    expect(report.skipped).toEqual([]);
    expect(report.results.map((r) => [r.name, r.ok])).toEqual([
      [PRIMARY_AGENT_NAME, true],
      ["analytics-bot", true],
      ["on-call-triage", true],
    ]);

    // 5a. Every one of the four had destroy() called on it and it resolved.
    expect(h.world.destroyedIds.sort()).toEqual(allFour.map((n) => h.doId(n)).sort());
    // 5b. Each one archived to R2 before its destroy, and in that order.
    expect(h.world.r2Keys).toHaveLength(4);
    for (const name of allFour) {
      expect(stepsFor(h.world, h.doId(name))).toEqual(["archive", "destroy"]);
    }
    // 5c. Not merely absent from listAgents(): no instance carrying any of
    //     those ids survives anywhere in the world.
    expect(h.world.instances.size).toBe(0);
    for (const name of allFour) {
      expect(h.world.peek(h.doId(name))).toBeNull();
    }
    // 5d. Addressing any of those ids again behaves like a fresh DO -
    //     empty state, consistent with recreation, never survival of the old
    //     data. (This is the closest thing to a positive "it no longer
    //     exists" check available; production code deliberately never does
    //     this, because addressing a destroyed agent resurrects it.)
    for (const name of allFour) {
      const revisited = await h.world.address(h.doId(name));
      expect(revisited.rows).toEqual([]);
    }
    expect(h.world.resurrections).toBe(4);

    // 5e. Registry empty -> only now may the caller destroy the Team DO.
    expect(report.remaining).toEqual([]);
    expect(await h.team.listAgents()).toEqual([]);
  });

  it("REGRESSION the gate exists for: the old hardcoded TEAM_AGENT_NAMES loop would have orphaned three of those four", async () => {
    const h = makeHarness();
    backfillPrimary(h, await h.team.listAgents());
    await createAgentLikeRoute(h, "Analytics Bot");
    await createAgentLikeRoute(h, "Release Notes");
    await createAgentLikeRoute(h, "On-call Triage");

    // What offboarding used to do: iterate a hardcoded ["agent_default"].
    const OLD_TEAM_AGENT_NAMES = [PRIMARY_AGENT_NAME];
    for (const name of OLD_TEAM_AGENT_NAMES) {
      await (await h.world.address(h.doId(name))).destroy();
    }
    expect(h.world.instances.size).toBe(3); // three live, unrecorded orphans

    // What it does now.
    const h2 = makeHarness();
    backfillPrimary(h2, await h2.team.listAgents());
    await createAgentLikeRoute(h2, "Analytics Bot");
    await createAgentLikeRoute(h2, "Release Notes");
    await createAgentLikeRoute(h2, "On-call Triage");
    await destroyAllTeamAgents(h2.team, h2.destroyAgent);
    expect(h2.world.instances.size).toBe(0);
  });
});
