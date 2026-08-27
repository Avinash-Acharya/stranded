import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { planAgentCreation, slugify, uniqueAgentName } from "./agent-naming";
import { listAgents, registerAgent, type SqlTaggedTemplate } from "./team-agents";

// Same fake-`this.sql`-over-real-embedded-SQLite idiom as team-agents.test.ts
// (see that file's header comment) - used here to prove the route's actual
// control flow (planAgentCreation gates registerAgent, not the other way
// around) against the real team_agents table, not just the pure decision
// function in isolation.
function fakeSql(db: DatabaseSync): SqlTaggedTemplate {
  return <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: (string | number | boolean | null)[]
  ): T[] => {
    let text = strings[0];
    for (let i = 0; i < values.length; i++) {
      text += "?" + strings[i + 1];
    }
    const bound = values.map((v) => (typeof v === "boolean" ? (v ? 1 : 0) : v));
    const stmt = db.prepare(text);
    if (/^\s*select/i.test(text)) {
      return stmt.all(...bound) as T[];
    }
    stmt.run(...bound);
    return [] as T[];
  };
}

function makeDb(): DatabaseSync {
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
      created_by       TEXT NOT NULL,
      created_at       TEXT NOT NULL,
      updated_at       TEXT NOT NULL
    )
  `);
  return db;
}

// Mirrors the POST /api/team/agent route's own control flow (server.ts):
// list -> plan -> only register if the plan says ok. Exercising it here
// against the real team-agents.ts functions (not a mock) is what makes the
// "no partial row" assertion below meaningful.
function simulateCreateRoute(sql: SqlTaggedTemplate, maxAgents: number, displayName: string, createdBy: string) {
  const existing = listAgents(sql);
  const plan = planAgentCreation(existing, maxAgents, displayName);
  if (plan.ok) {
    registerAgent(sql, plan.name, plan.displayName, false, createdBy);
  }
  return plan;
}

describe("slugify", () => {
  it("lowercases and hyphenates spaces", () => {
    expect(slugify("Invoice Watcher")).toBe("invoice-watcher");
  });

  it("collapses runs of non-alphanumeric characters into one hyphen", () => {
    expect(slugify("Invoice   Watcher!!  v2.0")).toBe("invoice-watcher-v2-0");
  });

  it("trims leading/trailing hyphens", () => {
    expect(slugify("  --Weird Name--  ")).toBe("weird-name");
  });

  it("falls back to 'agent' for empty/all-punctuation input", () => {
    expect(slugify("")).toBe("agent");
    expect(slugify("   ")).toBe("agent");
    expect(slugify("!!!")).toBe("agent");
  });
});

describe("uniqueAgentName", () => {
  it("returns the plain slug, unsuffixed, when it doesn't collide", () => {
    const result = uniqueAgentName("Invoice Watcher", []);
    expect(result).toEqual({ name: "invoice-watcher", suffixed: false });
  });

  it("appends -2 on a first collision", () => {
    const result = uniqueAgentName("Invoice Watcher", ["invoice-watcher"]);
    expect(result).toEqual({ name: "invoice-watcher-2", suffixed: true });
  });

  it("keeps incrementing past -2 until a free slot is found", () => {
    const result = uniqueAgentName("Invoice Watcher", [
      "invoice-watcher",
      "invoice-watcher-2",
      "invoice-watcher-3",
    ]);
    expect(result).toEqual({ name: "invoice-watcher-4", suffixed: true });
  });

  it("two creations with the same display name in one team produce distinct, unique slugs", () => {
    const first = uniqueAgentName("Invoice Watcher", []);
    const second = uniqueAgentName("Invoice Watcher", [first.name]);
    expect(first.name).toBe("invoice-watcher");
    expect(second.name).toBe("invoice-watcher-2");
    expect(first.name).not.toBe(second.name);
  });
});

describe("planAgentCreation", () => {
  it("allows creation when under the plan's agent limit, unsuffixed", () => {
    // maxAgents: 2, not 1 - an empty registry still implicitly has one real
    // agent (the primary, force-included below), so this needs headroom for
    // both it and the new one.
    const plan = planAgentCreation([], 2, "Invoice Watcher");
    expect(plan).toEqual({
      ok: true,
      name: "invoice-watcher",
      displayName: "Invoice Watcher",
      suffixed: false,
    });
  });

  it("rejects creation once the active-agent count meets maxAgents", () => {
    const existing = [{ name: "agent_default", status: "active" as const }];
    const plan = planAgentCreation(existing, 1, "Invoice Watcher");
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.status).toBe(409);
      expect(plan.error).toMatch(/plan allows up to 1/);
    }
  });

  it("archived/destroying agents don't count against the active limit", () => {
    const existing = [
      { name: "agent_default", status: "archived" as const },
      { name: "agent_old", status: "destroying" as const },
    ];
    const plan = planAgentCreation(existing, 1, "Invoice Watcher");
    expect(plan.ok).toBe(true);
  });

  it("resolves slug uniqueness only among active/inactive names still present in the registry", () => {
    const existing = [{ name: "invoice-watcher", status: "active" as const }];
    const plan = planAgentCreation(existing, 5, "Invoice Watcher");
    expect(plan).toEqual({
      ok: true,
      name: "invoice-watcher-2",
      displayName: "Invoice Watcher",
      suffixed: true,
    });
  });

  // Final whole-branch review finding 1: a legacy team whose primary was
  // never backfilled into team_agents (no row at all - `existingAgents` is
  // empty) has a real, running `agent_default` DO all the same. Before this
  // fix, activeCount was computed from the registry alone and undercounted
  // by one, so a free-tier team (maxAgents: 1) could create a *second*
  // agent via "+ New agent" without ever hitting its real plan cap.
  it("counts an unregistered-but-real primary against maxAgents, not just registered rows", () => {
    const plan = planAgentCreation([], 1, "Second Agent");
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.status).toBe(409);
      expect(plan.error).toMatch(/plan allows up to 1/);
    }
  });

  it("does not let the synthesized primary's phantom name collide with a real agent named similarly", () => {
    // agent_default can never be produced by slugify (it maps to
    // "agent-default", not "agent_default" - see agent-destroy.ts's
    // PRIMARY_AGENT_NAME comment), so this is just confirming the
    // fallback's synthesized row doesn't leak into the *returned* plan.
    const plan = planAgentCreation([], 5, "Agent Default");
    expect(plan.ok).toBe(true);
    if (plan.ok) expect(plan.name).toBe("agent-default");
  });
});

describe("create-route simulation (planAgentCreation gating the real team_agents table)", () => {
  it("creating an agent past maxAgents is rejected and leaves no partial registry row", () => {
    const sql = fakeSql(makeDb());
    // Realistic precondition: by the time "+ New agent" is reachable, the
    // team's primary is already registered (either via Task 8's calibration
    // flow or the offboarding backfill) - maxAgents: 2 leaves room for
    // exactly the primary plus one more.
    registerAgent(sql, "agent_default", "Default Agent", true, "u_owner");
    const first = simulateCreateRoute(sql, 2, "Invoice Watcher", "u_owner");
    expect(first.ok).toBe(true);
    expect(listAgents(sql)).toHaveLength(2);

    // A second creation attempt is over the limit - registerAgent must
    // never run, so the registry is unchanged.
    const second = simulateCreateRoute(sql, 2, "Second Agent", "u_owner");
    expect(second.ok).toBe(false);
    const rows = listAgents(sql);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.name === "invoice-watcher")?.display_name).toBe("Invoice Watcher");
  });

  // Final whole-branch review finding 1, exercised against the real
  // team_agents table this time: a team with NO team_agents row for its
  // primary at all (the legacy-team gap, not simulated above) still can't
  // create a second agent past maxAgents: 1 via "+ New agent" - the
  // unregistered primary counts against the cap even though the registry
  // itself is empty.
  it("an unregistered primary counts against maxAgents even though the registry is empty", () => {
    const sql = fakeSql(makeDb());
    const plan = simulateCreateRoute(sql, 1, "Second Agent", "u_owner");
    expect(plan.ok).toBe(false);
    expect(listAgents(sql)).toHaveLength(0);
  });

  it("two creations with the same display name in one team produce two distinct, unique slugs", () => {
    const sql = fakeSql(makeDb());
    const first = simulateCreateRoute(sql, 5, "Invoice Watcher", "u_owner");
    const second = simulateCreateRoute(sql, 5, "Invoice Watcher", "u_owner");
    expect(first.ok && second.ok).toBe(true);
    const rows = listAgents(sql);
    expect(rows.map((r) => r.name).sort()).toEqual(["invoice-watcher", "invoice-watcher-2"]);
  });
});
