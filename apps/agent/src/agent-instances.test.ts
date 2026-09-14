import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { SqlTaggedTemplate } from "./team-agents";
import {
  backfillOwnerInstance,
  listInstances,
  registerInstance,
  removeInstance,
  removeInstancesForDefinition,
} from "./agent-instances";

// Same fake-`this.sql` idiom as team-agents.test.ts, backed by real embedded
// SQLite (node:sqlite) rather than a hand-rolled Map, for the same reason:
// this table's "reject a duplicate instance_key" behavior is a PRIMARY KEY
// constraint, not app-level logic.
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

// Same DDL as team.ts's ensureReady() - kept literally in sync there rather
// than shared as a string constant, matching team-agents.test.ts's own note
// on why (tagged templates bind interpolated values, they don't splice SQL).
function makeDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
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

describe("agent_instances registry", () => {
  it("register + list round-trip for an owner instance", () => {
    const sql = fakeSql(makeDb());
    registerInstance(sql, "team_dev:agent_default", "agent_default", null);
    const rows = listInstances(sql, "agent_default");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      instance_key: "team_dev:agent_default",
      definition_name: "agent_default",
      end_user_id: null,
    });
  });

  it("registerInstance rejects a duplicate instance_key instead of silently overwriting", () => {
    const sql = fakeSql(makeDb());
    registerInstance(sql, "team_dev:agent_default", "agent_default", null);
    expect(() => registerInstance(sql, "team_dev:agent_default", "agent_default", null)).toThrow();
    expect(listInstances(sql, "agent_default")).toHaveLength(1);
  });

  it("a definition can have more than one instance", () => {
    const sql = fakeSql(makeDb());
    registerInstance(sql, "team_dev:support-bot", "support-bot", null);
    registerInstance(sql, "team_dev:support-bot:u:eu_1", "support-bot", "eu_1");
    registerInstance(sql, "team_dev:support-bot:u:eu_2", "support-bot", "eu_2");
    const rows = listInstances(sql, "support-bot");
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.end_user_id).sort()).toEqual([null, "eu_1", "eu_2"].sort());
  });

  it("listInstances only returns rows for the requested definition", () => {
    const sql = fakeSql(makeDb());
    registerInstance(sql, "team_dev:agent_default", "agent_default", null);
    registerInstance(sql, "team_dev:support-bot", "support-bot", null);
    expect(listInstances(sql, "agent_default")).toHaveLength(1);
    expect(listInstances(sql, "support-bot")).toHaveLength(1);
  });

  it("backfillOwnerInstance is a harmless no-op against an already-registered key", () => {
    const sql = fakeSql(makeDb());
    registerInstance(sql, "team_dev:agent_default", "agent_default", null);
    expect(() => backfillOwnerInstance(sql, "team_dev:agent_default", "agent_default")).not.toThrow();
    expect(listInstances(sql, "agent_default")).toHaveLength(1);
  });

  it("backfillOwnerInstance creates the row when it's missing", () => {
    const sql = fakeSql(makeDb());
    backfillOwnerInstance(sql, "team_dev:agent_default", "agent_default");
    const rows = listInstances(sql, "agent_default");
    expect(rows).toHaveLength(1);
    expect(rows[0].end_user_id).toBeNull();
  });

  it("removeInstance removes only the named key", () => {
    const sql = fakeSql(makeDb());
    registerInstance(sql, "team_dev:support-bot", "support-bot", null);
    registerInstance(sql, "team_dev:support-bot:u:eu_1", "support-bot", "eu_1");
    removeInstance(sql, "team_dev:support-bot:u:eu_1");
    const rows = listInstances(sql, "support-bot");
    expect(rows).toHaveLength(1);
    expect(rows[0].end_user_id).toBeNull();
  });

  it("removeInstance on a nonexistent key is a harmless no-op", () => {
    const sql = fakeSql(makeDb());
    expect(() => removeInstance(sql, "team_dev:does_not_exist")).not.toThrow();
  });

  it("removeInstancesForDefinition clears every instance of that definition and nothing else", () => {
    const sql = fakeSql(makeDb());
    registerInstance(sql, "team_dev:support-bot", "support-bot", null);
    registerInstance(sql, "team_dev:support-bot:u:eu_1", "support-bot", "eu_1");
    registerInstance(sql, "team_dev:agent_default", "agent_default", null);
    removeInstancesForDefinition(sql, "support-bot");
    expect(listInstances(sql, "support-bot")).toHaveLength(0);
    expect(listInstances(sql, "agent_default")).toHaveLength(1);
  });
});
