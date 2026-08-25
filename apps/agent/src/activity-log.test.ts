import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { getActivityFacets, listActivity } from "./activity-log";
import type { SqlTaggedTemplate } from "./team-agents";

// Same fakeSql shim as team-agents.test.ts - a real embedded SQLite
// (node:sqlite) behind the exact tagged-template shape `this.sql` has, so
// the WHERE clause and LIKE/ESCAPE syntax in activity-log.ts are exercised
// against real SQLite semantics, not just JS logic.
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

// Same DDL as team.ts's ensureReady(), kept literally in sync there per the
// same reasoning as team-agents.test.ts's makeDb().
function makeDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE activity_log (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      task_name TEXT,
      agent_name TEXT NOT NULL,
      run_id TEXT NOT NULL,
      triggered_by TEXT NOT NULL,
      user_text TEXT NOT NULL,
      assistant_text TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);
  return db;
}

function insert(
  db: DatabaseSync,
  row: Partial<{
    id: string;
    kind: string;
    task_name: string | null;
    agent_name: string;
    run_id: string;
    triggered_by: string;
    user_text: string;
    assistant_text: string;
    status: string;
    created_at: string;
  }> & { id: string; created_at: string },
): void {
  db.prepare(
    `INSERT INTO activity_log
      (id, kind, task_name, agent_name, run_id, triggered_by, user_text, assistant_text, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.kind ?? "chat",
    row.task_name ?? null,
    row.agent_name ?? "agent_default",
    row.run_id ?? "run_1",
    row.triggered_by ?? "u_dev",
    row.user_text ?? "hello",
    row.assistant_text ?? "hi",
    row.status ?? "completed",
    row.created_at,
  );
}

describe("listActivity", () => {
  it("returns rows newest-first with no filters", () => {
    const db = makeDb();
    insert(db, { id: "1", created_at: "2026-08-20 10:00:00" });
    insert(db, { id: "2", created_at: "2026-08-21 10:00:00" });
    const page = listActivity(fakeSql(db), {});
    expect(page.entries.map((e) => e.id)).toEqual(["2", "1"]);
    expect(page.nextCursor).toBeNull();
  });

  it("filters by kind and status together", () => {
    const db = makeDb();
    insert(db, { id: "1", kind: "chat", status: "completed", created_at: "2026-08-20 10:00:00" });
    insert(db, { id: "2", kind: "scheduled", status: "error", created_at: "2026-08-21 10:00:00" });
    insert(db, { id: "3", kind: "scheduled", status: "completed", created_at: "2026-08-22 10:00:00" });
    const page = listActivity(fakeSql(db), { kind: "scheduled", status: "error" });
    expect(page.entries.map((e) => e.id)).toEqual(["2"]);
  });

  it("filters by agent and by triggered_by", () => {
    const db = makeDb();
    insert(db, { id: "1", agent_name: "agent_default", triggered_by: "u_dev", created_at: "2026-08-20 10:00:00" });
    insert(db, { id: "2", agent_name: "agent_b", triggered_by: "scheduler", created_at: "2026-08-21 10:00:00" });
    expect(listActivity(fakeSql(db), { agentName: "agent_b" }).entries.map((e) => e.id)).toEqual(["2"]);
    expect(listActivity(fakeSql(db), { triggeredBy: "scheduler" }).entries.map((e) => e.id)).toEqual(["2"]);
  });

  it("day filter is inclusive of the whole boundary day in UTC", () => {
    const db = makeDb();
    insert(db, { id: "1", created_at: "2026-08-19 23:59:59" });
    insert(db, { id: "2", created_at: "2026-08-20 00:00:00" });
    insert(db, { id: "3", created_at: "2026-08-20 23:59:59" });
    insert(db, { id: "4", created_at: "2026-08-21 00:00:00" });
    const page = listActivity(fakeSql(db), { sinceDay: "2026-08-20", untilDay: "2026-08-20" });
    expect(page.entries.map((e) => e.id).sort()).toEqual(["2", "3"]);
  });

  it("free-text search matches user_text, assistant_text, task_name, and agent_name", () => {
    const db = makeDb();
    insert(db, { id: "1", user_text: "deploy the worker", created_at: "2026-08-20 10:00:00" });
    insert(db, { id: "2", assistant_text: "deployed successfully", created_at: "2026-08-21 10:00:00" });
    insert(db, { id: "3", task_name: "nightly-deploy", created_at: "2026-08-22 10:00:00" });
    insert(db, { id: "4", user_text: "unrelated", created_at: "2026-08-23 10:00:00" });
    const page = listActivity(fakeSql(db), { q: "deploy" });
    expect(page.entries.map((e) => e.id).sort()).toEqual(["1", "2", "3"]);
  });

  it("escapes LIKE wildcards in search input instead of treating them as wildcards", () => {
    const db = makeDb();
    insert(db, { id: "1", user_text: "50% done", created_at: "2026-08-20 10:00:00" });
    insert(db, { id: "2", user_text: "completely different", created_at: "2026-08-21 10:00:00" });
    const page = listActivity(fakeSql(db), { q: "50%" });
    expect(page.entries.map((e) => e.id)).toEqual(["1"]);
  });

  it("paginates via keyset cursor without skipping or repeating rows across same-second timestamps", () => {
    const db = makeDb();
    // Five rows sharing one timestamp - only `id` (DESC) breaks the tie.
    for (const id of ["a", "b", "c", "d", "e"]) {
      insert(db, { id, created_at: "2026-08-20 10:00:00" });
    }
    const sql = fakeSql(db);
    const page1 = listActivity(sql, { limit: 2 });
    expect(page1.entries.map((e) => e.id)).toEqual(["e", "d"]);
    expect(page1.nextCursor).toEqual({ createdAt: "2026-08-20 10:00:00", id: "d" });

    const page2 = listActivity(sql, { limit: 2, cursor: page1.nextCursor });
    expect(page2.entries.map((e) => e.id)).toEqual(["c", "b"]);
    expect(page2.nextCursor).toEqual({ createdAt: "2026-08-20 10:00:00", id: "b" });

    const page3 = listActivity(sql, { limit: 2, cursor: page2.nextCursor });
    expect(page3.entries.map((e) => e.id)).toEqual(["a"]);
    expect(page3.nextCursor).toBeNull();
  });

  it("clamps limit into [1, 100]", () => {
    const db = makeDb();
    for (let i = 0; i < 5; i++) {
      insert(db, { id: String(i), created_at: `2026-08-2${i} 10:00:00` });
    }
    expect(listActivity(fakeSql(db), { limit: 0 }).entries).toHaveLength(1);
    expect(listActivity(fakeSql(db), { limit: 9999 }).entries).toHaveLength(5);
  });
});

describe("getActivityFacets", () => {
  it("returns distinct agents and actors across the whole retained window", () => {
    const db = makeDb();
    insert(db, { id: "1", agent_name: "agent_default", triggered_by: "u_dev", created_at: "2026-08-20 10:00:00" });
    insert(db, { id: "2", agent_name: "agent_default", triggered_by: "u_dev", created_at: "2026-08-21 10:00:00" });
    insert(db, { id: "3", agent_name: "agent_b", triggered_by: "scheduler", created_at: "2026-08-22 10:00:00" });
    const facets = getActivityFacets(fakeSql(db));
    expect(facets.agents).toEqual(["agent_b", "agent_default"]);
    expect(facets.actors).toEqual(["scheduler", "u_dev"]);
  });
});
