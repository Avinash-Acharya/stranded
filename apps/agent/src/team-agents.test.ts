import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  getAgentSuspension,
  isAgentMetered,
  listAgents,
  markAgentDestroying,
  registerAgent,
  removeAgent,
  setAgentDisplayName,
  setAgentEndUserMcp,
  setAgentEndUserSchedules,
  setAgentEndUserUploads,
  setAgentMetered,
  setAgentSuspension,
  type SqlTaggedTemplate,
  updateAgentStage,
  updateAgentSummary,
} from "./team-agents";

// Minimal stand-in for a DO's own `this.sql` tagged template, backed by a
// real embedded SQLite (node:sqlite) rather than a hand-rolled Map. This
// repo's vitest setup has no @cloudflare/vitest-pool-workers (same gap
// agent-profile.ts's header comment documents), and this table's "reject a
// duplicate name" behavior is a PRIMARY KEY constraint, not app-level logic -
// a fake that didn't actually enforce it wouldn't exercise real behavior.
function fakeSql(db: DatabaseSync): SqlTaggedTemplate {
  return <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: (string | number | boolean | null)[]
  ): T[] => {
    let text = strings[0];
    for (let i = 0; i < values.length; i++) {
      text += "?" + strings[i + 1];
    }
    // node:sqlite's own parameter type (SQLInputValue) doesn't include
    // `boolean`, unlike the wider SqlTaggedTemplate signature this fake is
    // standing in for - convert the same way Cloudflare's real SQLite
    // binding does, since nothing here ever actually sends a boolean
    // (registerAgent's `isPrimary` is already 0/1 by the time it reaches
    // `sql` - see team-agents.ts).
    const bound = values.map((v) => (typeof v === "boolean" ? (v ? 1 : 0) : v));
    const stmt = db.prepare(text);
    if (/^\s*select/i.test(text)) {
      return stmt.all(...bound) as T[];
    }
    stmt.run(...bound);
    return [] as T[];
  };
}

// Same DDL as team.ts's ensureReady() - kept literally in sync there rather
// than shared as a string constant, since `this.sql`/the fake `sql` here are
// both tagged-template functions that treat interpolated values as bind
// parameters, not raw SQL text (no clean way to splice a shared string into
// either without breaking that).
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
  return db;
}

describe("team_agents registry (Task 2)", () => {
  it("register + list round-trip", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Default Agent", true, "u_dev");
    const rows = listAgents(sql);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "agent_default",
      display_name: "Default Agent",
      is_primary: 1,
      status: "active",
      task_count: 0,
      schedule_summary: null,
      created_by: "u_dev",
    });
  });

  it("rejects a duplicate name instead of silently overwriting", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Default Agent", true, "u_dev");
    expect(() => registerAgent(sql, "agent_default", "Second try", false, "u_dev")).toThrow();
    // the original row is untouched by the rejected insert
    const rows = listAgents(sql);
    expect(rows).toHaveLength(1);
    expect(rows[0].display_name).toBe("Default Agent");
  });

  it("updateAgentSummary no-ops on a nonexistent name rather than throwing", () => {
    const sql = fakeSql(makeDb());
    expect(() =>
      updateAgentSummary(sql, "does_not_exist", { taskCount: 3, scheduleSummary: "daily" }),
    ).not.toThrow();
    expect(listAgents(sql)).toHaveLength(0);
  });

  it("updateAgentSummary updates only the two display-hint columns plus updated_at", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Default Agent", true, "u_dev");
    updateAgentSummary(sql, "agent_default", { taskCount: 5, scheduleSummary: "every day at 09:00" });
    const row = listAgents(sql)[0];
    expect(row.task_count).toBe(5);
    expect(row.schedule_summary).toBe("every day at 09:00");
    expect(row.display_name).toBe("Default Agent");
    expect(row.status).toBe("active");
  });

  it("markAgentDestroying then removeAgent leaves listAgents() without that row", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_second", "Second Agent", false, "u_dev");
    markAgentDestroying(sql, "agent_second");
    expect(listAgents(sql)).toHaveLength(1);
    expect(listAgents(sql)[0].status).toBe("destroying");
    removeAgent(sql, "agent_second");
    expect(listAgents(sql)).toHaveLength(0);
  });

  it("removeAgent on a nonexistent name is a harmless no-op", () => {
    const sql = fakeSql(makeDb());
    expect(() => removeAgent(sql, "does_not_exist")).not.toThrow();
  });

  it("setAgentDisplayName updates only display_name (and updated_at), leaving other fields intact", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Old Name", true, "u_dev");
    setAgentDisplayName(sql, "agent_default", "New Name");
    const row = listAgents(sql)[0];
    expect(row.display_name).toBe("New Name");
    expect(row.is_primary).toBe(1);
    expect(row.status).toBe("active");
    expect(row.created_by).toBe("u_dev");
  });

  it("updateAgentStage updates only current_stage plus updated_at", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Default Agent", true, "u_dev");
    updateAgentStage(sql, "agent_default", "calling_tool:set_context");
    const row = listAgents(sql)[0];
    expect(row.current_stage).toBe("calling_tool:set_context");
    expect(row.task_count).toBe(0);
    updateAgentStage(sql, "agent_default", null);
    expect(listAgents(sql)[0].current_stage).toBeNull();
  });

  it("updateAgentStage no-ops on a nonexistent name rather than throwing", () => {
    const sql = fakeSql(makeDb());
    expect(() => updateAgentStage(sql, "does_not_exist", "thinking")).not.toThrow();
    expect(listAgents(sql)).toHaveLength(0);
  });

  it("listAgents returns all rows regardless of status", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Default Agent", true, "u_dev");
    registerAgent(sql, "agent_second", "Second Agent", false, "u_dev");
    markAgentDestroying(sql, "agent_second");
    const rows = listAgents(sql);
    expect(rows.map((r) => r.name).sort()).toEqual(["agent_default", "agent_second"]);
  });
});

describe("the platform kill switch (pivot doc §10)", () => {
  it("a new agent is not suspended", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Default Agent", true, "u_dev");
    expect(getAgentSuspension(sql, "agent_default")).toBeNull();
    expect(listAgents(sql)[0].suspended_at).toBeNull();
  });

  it("suspend + lift round-trip", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Default Agent", true, "u_dev");
    setAgentSuspension(sql, "agent_default", { at: "2026-09-15T10:00:00.000Z", reason: "phishing" });
    expect(getAgentSuspension(sql, "agent_default")).toEqual({
      at: "2026-09-15T10:00:00.000Z",
      reason: "phishing",
    });
    setAgentSuspension(sql, "agent_default", null);
    expect(getAgentSuspension(sql, "agent_default")).toBeNull();
  });

  it("suspends one agent without touching its siblings", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Default Agent", true, "u_dev");
    registerAgent(sql, "agent_second", "Second Agent", false, "u_dev");
    setAgentSuspension(sql, "agent_second", { at: "2026-09-15T10:00:00.000Z", reason: "spam" });
    expect(getAgentSuspension(sql, "agent_default")).toBeNull();
    expect(getAgentSuspension(sql, "agent_second")).not.toBeNull();
  });

  it("leaves status alone, so a suspension is not an archive", () => {
    // The two are orthogonal on purpose - see TeamAgentRow.suspended_at.
    // If a suspension ever started writing `status`, archiving's plan-cap
    // accounting would quietly hand the team a free agent slot.
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Default Agent", true, "u_dev");
    setAgentSuspension(sql, "agent_default", { at: "2026-09-15T10:00:00.000Z", reason: "abuse" });
    expect(listAgents(sql)[0].status).toBe("active");
  });

  it("does not move updated_at - an operator action is not the builder's edit", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Default Agent", true, "u_dev");
    const before = listAgents(sql)[0].updated_at;
    setAgentSuspension(sql, "agent_default", { at: "2026-09-15T10:00:00.000Z", reason: "abuse" });
    expect(listAgents(sql)[0].updated_at).toBe(before);
  });

  it("reads an unknown name as not suspended rather than throwing", () => {
    const sql = fakeSql(makeDb());
    expect(getAgentSuspension(sql, "does_not_exist")).toBeNull();
    expect(() => setAgentSuspension(sql, "does_not_exist", null)).not.toThrow();
  });

  it("survives a round-trip through archive and back", () => {
    // A builder must not be able to clear an operator suspension by
    // archiving and unarchiving their own agent.
    const sql = fakeSql(makeDb());
    registerAgent(sql, "agent_default", "Default Agent", true, "u_dev");
    setAgentSuspension(sql, "agent_default", { at: "2026-09-15T10:00:00.000Z", reason: "abuse" });
    markAgentDestroying(sql, "agent_default");
    expect(getAgentSuspension(sql, "agent_default")).not.toBeNull();
  });
});

describe("the meter's on switch (metered)", () => {
  it("is off until a price is declared", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    expect(isAgentMetered(sql, "triage")).toBe(false);
    expect(listAgents(sql)[0].metered).toBe(0);
  });

  it("turns on and off again", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    setAgentMetered(sql, "triage", true);
    expect(isAgentMetered(sql, "triage")).toBe(true);
    setAgentMetered(sql, "triage", false);
    expect(isAgentMetered(sql, "triage")).toBe(false);
  });

  // A lookup miss must not refuse a turn: an agent that is not in the
  // registry cannot have had a price declared for it.
  it("answers false for an agent that does not exist", () => {
    expect(isAgentMetered(fakeSql(makeDb()), "ghost")).toBe(false);
  });

  it("does not touch its neighbours", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    registerAgent(sql, "billing", "Billing", false, "u_dev");
    setAgentMetered(sql, "triage", true);
    expect(isAgentMetered(sql, "billing")).toBe(false);
  });
});

describe("the inbound-MCP grant (end_user_mcp)", () => {
  it("is off on a newly registered agent", () => {
    // The default a builder gets without touching anything, and the one that
    // matters: `ask_agent` spends their model key from somebody else's editor.
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    expect(listAgents(sql)[0].end_user_mcp).toBe(0);
  });

  it("round-trips on and off again", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    setAgentEndUserMcp(sql, "triage", true);
    expect(listAgents(sql)[0].end_user_mcp).toBe(1);
    setAgentEndUserMcp(sql, "triage", false);
    expect(listAgents(sql)[0].end_user_mcp).toBe(0);
  });

  it("touches nothing else, and only the agent it names", () => {
    // A permission that rides along with other writes is a permission that
    // gets flipped by a form save carrying a stale copy of it.
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    registerAgent(sql, "billing", "Billing", false, "u_dev");
    updateAgentSummary(sql, "triage", { taskCount: 3, scheduleSummary: "daily", purpose: "sort" });
    setAgentEndUserMcp(sql, "triage", true);

    const triage = listAgents(sql).find((a) => a.name === "triage")!;
    expect(triage.end_user_mcp).toBe(1);
    expect(triage.task_count).toBe(3);
    expect(triage.purpose).toBe("sort");
    expect(triage.display_name).toBe("Triage");
    expect(listAgents(sql).find((a) => a.name === "billing")!.end_user_mcp).toBe(0);
  });

  it("no-ops on a nonexistent name rather than throwing", () => {
    const sql = fakeSql(makeDb());
    expect(() => setAgentEndUserMcp(sql, "ghost", true)).not.toThrow();
  });
});

// The MIRROR of the grant that lives on `agent_profile`, kept here so a
// customer's dashboard can ask "which of this operator's agents offer
// schedules" in one read rather than one per agent. These tests are about
// the copy behaving like every other registry column; whether a schedule may
// actually be armed is decided on the agent's own DO and tested there.
describe("the customer-schedules mirror (end_user_schedules)", () => {
  it("is off on a newly registered agent", () => {
    // The default has to be off even though the source of truth might be on:
    // an ALTER cannot know, and a mirror that defaulted to 1 would offer
    // every customer in the product a feature their operator never granted.
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    expect(listAgents(sql)[0].end_user_schedules).toBe(0);
  });

  it("round-trips on and off again", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    setAgentEndUserSchedules(sql, "triage", true);
    expect(listAgents(sql)[0].end_user_schedules).toBe(1);
    setAgentEndUserSchedules(sql, "triage", false);
    expect(listAgents(sql)[0].end_user_schedules).toBe(0);
  });

  it("names one agent and leaves the rest alone", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    registerAgent(sql, "billing", "Billing", false, "u_dev");
    setAgentEndUserSchedules(sql, "triage", true);
    expect(listAgents(sql).find((a) => a.name === "billing")!.end_user_schedules).toBe(0);
  });

  it("is independent of the other grants on this row", () => {
    // Four booleans on one table, each written by its own function. A save
    // that replayed a whole row would flip the three it was not about.
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    setAgentEndUserSchedules(sql, "triage", true);
    const row = listAgents(sql)[0]!;
    expect(row.end_user_schedules).toBe(1);
    expect(row.end_user_mcp).toBe(0);
    expect(row.metered).toBe(0);
    expect(row.end_user_uploads).toBe(0);
  });

  it("no-ops on a nonexistent name rather than throwing", () => {
    const sql = fakeSql(makeDb());
    expect(() => setAgentEndUserSchedules(sql, "ghost", true)).not.toThrow();
  });
});

describe("the customer-uploads mirror (end_user_uploads)", () => {
  it("is off on a newly registered agent", () => {
    // Off is right twice over here, not just conservative: an image costs
    // the BUILDER's model key, and the model their key points at may not be
    // able to see one at all.
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    expect(listAgents(sql)[0].end_user_uploads).toBe(0);
  });

  it("round-trips on and off again", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    setAgentEndUserUploads(sql, "triage", true);
    expect(listAgents(sql)[0].end_user_uploads).toBe(1);
    setAgentEndUserUploads(sql, "triage", false);
    expect(listAgents(sql)[0].end_user_uploads).toBe(0);
  });

  it("names one agent and leaves the rest alone", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    registerAgent(sql, "billing", "Billing", false, "u_dev");
    setAgentEndUserUploads(sql, "triage", true);
    expect(listAgents(sql).find((a) => a.name === "billing")!.end_user_uploads).toBe(0);
  });

  it("touches none of the other three grants", () => {
    const sql = fakeSql(makeDb());
    registerAgent(sql, "triage", "Triage", true, "u_dev");
    setAgentEndUserUploads(sql, "triage", true);
    const row = listAgents(sql)[0]!;
    expect(row.end_user_uploads).toBe(1);
    expect(row.end_user_schedules).toBe(0);
    expect(row.end_user_mcp).toBe(0);
    expect(row.metered).toBe(0);
  });

  it("no-ops on a nonexistent name rather than throwing", () => {
    const sql = fakeSql(makeDb());
    expect(() => setAgentEndUserUploads(sql, "ghost", true)).not.toThrow();
  });
});
