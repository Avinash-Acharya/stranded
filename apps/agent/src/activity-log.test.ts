import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { activityDetail, getActivityFacets, listActivity } from "./activity-log";
import type { SqlTaggedTemplate } from "./team-agents";

describe("activityDetail", () => {
  it("lets an operator-written log line through", () => {
    expect(activityDetail("config", "", "model changed")).toBe("model changed");
    expect(activityDetail("system", "", "GitHub token expired")).toBe("GitHub token expired");
  });

  it("joins both halves when a log line uses them", () => {
    expect(activityDetail("config", 'Added knowledge document "Refunds"', "8 passages indexed")).toBe(
      'Added knowledge document "Refunds" - 8 passages indexed',
    );
  });

  it("blanks every conversation turn, whatever the columns hold", () => {
    // The columns are non-empty here on purpose: this is the guarantee that a
    // row written before the write-side suppression shipped still cannot be
    // read back out.
    for (const kind of ["chat", "scheduled", "webhook", "email", "slack"]) {
      expect(activityDetail(kind, "what is my balance", "it is $12")).toBe("");
    }
  });

  it("blanks a kind nobody has thought of yet", () => {
    // An allowlist, so the next trigger type added is silent by default
    // rather than leaking its transcript until someone reviews it.
    expect(activityDetail("sms", "hello", "hi")).toBe("");
  });

  it("tolerates null columns and trims to empty", () => {
    expect(activityDetail("config", null, null)).toBe("");
    expect(activityDetail("config", "   ", "  ")).toBe("");
  });
});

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

  it("uses an already-expanded bound verbatim, for a local calendar day", () => {
    // A calendar day is LOCAL and this column is UTC, so only the browser
    // knows where the boundary falls. It sends the bounds it worked out
    // against the viewer's own midnight - in IST, "20 August" starts at
    // 18:30 UTC on the 19th - and they are used as given rather than
    // re-expanded around Greenwich.
    const db = makeDb();
    insert(db, { id: "1", created_at: "2026-08-19 18:29:59" });
    insert(db, { id: "2", created_at: "2026-08-19 18:30:00" });
    insert(db, { id: "3", created_at: "2026-08-20 18:29:59" });
    insert(db, { id: "4", created_at: "2026-08-20 18:30:00" });
    const page = listActivity(fakeSql(db), {
      sinceDay: "2026-08-19 18:30:00",
      untilDay: "2026-08-20 18:29:59",
    });
    expect(page.entries.map((e) => e.id).sort()).toEqual(["2", "3"]);
  });

  it("still expands a bare day, because the MCP tool sends one", () => {
    // The bare-day form is the documented shape of this parameter and
    // `get_activity` has no browser to ask. Both shapes have to work or the
    // fix for one surface is a break on another.
    const db = makeDb();
    insert(db, { id: "1", created_at: "2026-08-20 00:00:00" });
    insert(db, { id: "2", created_at: "2026-08-21 00:00:00" });
    expect(
      listActivity(fakeSql(db), { sinceDay: "2026-08-20", untilDay: "2026-08-20" }).entries.map(
        (e) => e.id,
      ),
    ).toEqual(["1"]);
  });

  it("free-text search matches task_name and agent_name", () => {
    const db = makeDb();
    insert(db, { id: "3", task_name: "nightly-deploy", created_at: "2026-08-22 10:00:00" });
    insert(db, { id: "4", agent_name: "deploy-bot", created_at: "2026-08-23 10:00:00" });
    insert(db, { id: "5", task_name: "unrelated", created_at: "2026-08-24 10:00:00" });
    const page = listActivity(fakeSql(db), { q: "deploy" });
    expect(page.entries.map((e) => e.id).sort()).toEqual(["3", "4"]);
  });

  it("NEVER matches message text, so redaction cannot be defeated by searching", () => {
    // THE SECURITY PROPERTY, not a behaviour change with a test bolted on.
    // `listActivity` blanks a conversation turn's text on the way out; if the
    // LIKE clauses still matched those columns, a builder could ask "how many
    // rows contain 'invoice'" and recover a customer's message a character at
    // a time from the result count. Redaction and search had to go together.
    const db = makeDb();
    insert(db, {
      id: "1",
      kind: "chat",
      user_text: "my password is hunter2",
      assistant_text: "understood",
      created_at: "2026-08-20 10:00:00",
    });
    expect(listActivity(fakeSql(db), { q: "hunter2" }).entries).toEqual([]);
    expect(listActivity(fakeSql(db), { q: "understood" }).entries).toEqual([]);
    // And the row itself is still listed - it just says nothing.
    const all = listActivity(fakeSql(db), {});
    expect(all.entries.map((e) => e.id)).toEqual(["1"]);
    expect(all.entries[0]?.detail).toBe("");
  });

  it("escapes LIKE wildcards in search input instead of treating them as wildcards", () => {
    const db = makeDb();
    insert(db, { id: "1", task_name: "50% done", created_at: "2026-08-20 10:00:00" });
    insert(db, { id: "2", task_name: "completely different", created_at: "2026-08-21 10:00:00" });
    const page = listActivity(fakeSql(db), { q: "50%" });
    expect(page.entries.map((e) => e.id)).toEqual(["1"]);
  });

  it("carries the operator's own log line through for a system or config row", () => {
    // The half that must survive: "this helps in debugging" is about these
    // rows, which are written by us, not by anybody's keyboard.
    const db = makeDb();
    insert(db, {
      id: "1",
      kind: "config",
      user_text: "",
      assistant_text: "model changed",
      created_at: "2026-08-20 10:00:00",
    });
    insert(db, {
      id: "2",
      kind: "system",
      user_text: "Retention sweep (7-day window)",
      assistant_text: "Deleted 12 messages older than 7 days.",
      created_at: "2026-08-21 10:00:00",
    });
    const byId = new Map(listActivity(fakeSql(db), {}).entries.map((e) => [e.id, e.detail]));
    expect(byId.get("1")).toBe("model changed");
    expect(byId.get("2")).toBe(
      "Retention sweep (7-day window) - Deleted 12 messages older than 7 days.",
    );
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
