import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { SqlTaggedTemplate } from "./team-agents";
import {
  getUsageByAgent,
  getUsageSummary,
  recordRunOutcome,
  type RunOutcomeEntry,
} from "./run-outcomes";

// Same fake-`this.sql` idiom as agent-instances.test.ts, backed by real
// embedded SQLite (node:sqlite) rather than a hand-rolled Map.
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
// than shared as a string constant, matching agent-instances.test.ts's own
// note on why (tagged templates bind interpolated values, they don't splice
// SQL).
function makeDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE run_outcomes (
      id            TEXT PRIMARY KEY,
      agent_name    TEXT NOT NULL,
      end_user_id   TEXT,
      kind          TEXT NOT NULL,
      status        TEXT NOT NULL,
      run_id        TEXT NOT NULL,
      duration_ms   INTEGER,
      input_tokens  INTEGER,
      output_tokens INTEGER,
      total_tokens  INTEGER,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  return db;
}

function entry(overrides: Partial<RunOutcomeEntry> = {}): RunOutcomeEntry {
  return {
    agentName: "agent_default",
    endUserId: null,
    kind: "chat",
    status: "completed",
    runId: crypto.randomUUID(),
    durationMs: 1200,
    inputTokens: 500,
    outputTokens: 200,
    totalTokens: 700,
    ...overrides,
  };
}

describe("run_outcomes", () => {
  it("records a row that round-trips through getUsageSummary", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(sql, entry());
    const summary = getUsageSummary(sql, { agentName: "agent_default" });
    expect(summary).toEqual({
      runCount: 1,
      completedCount: 1,
      errorCount: 0,
      abortedCount: 0,
      distinctEndUsers: 0,
      totalTokens: 700,
      avgDurationMs: 1200,
    });
  });

  it("splits completed/error/aborted and counts distinct end users", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(sql, entry({ status: "completed", endUserId: "eu1", totalTokens: 100 }));
    recordRunOutcome(sql, entry({ status: "error", endUserId: "eu1", totalTokens: 50 }));
    recordRunOutcome(sql, entry({ status: "aborted", endUserId: "eu2", totalTokens: 0 }));
    recordRunOutcome(sql, entry({ status: "completed", endUserId: null, totalTokens: 200 }));

    const summary = getUsageSummary(sql, { agentName: "agent_default" });
    expect(summary.runCount).toBe(4);
    expect(summary.completedCount).toBe(2);
    expect(summary.errorCount).toBe(1);
    expect(summary.abortedCount).toBe(1);
    // Only eu1/eu2 count - the null (owner-instance) row is not an end user.
    expect(summary.distinctEndUsers).toBe(2);
    expect(summary.totalTokens).toBe(350);
  });

  it("scopes to one agent's rows only", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(sql, entry({ agentName: "agent_default" }));
    recordRunOutcome(sql, entry({ agentName: "other_agent" }));

    const summary = getUsageSummary(sql, { agentName: "agent_default" });
    expect(summary.runCount).toBe(1);
  });

  it("scopes to one end user when endUserId is given", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(sql, entry({ endUserId: "eu1", totalTokens: 10 }));
    recordRunOutcome(sql, entry({ endUserId: "eu2", totalTokens: 20 }));

    const summary = getUsageSummary(sql, { agentName: "agent_default", endUserId: "eu1" });
    expect(summary.runCount).toBe(1);
    expect(summary.totalTokens).toBe(10);
  });

  it("excludes rows older than the sinceDays window", () => {
    const db = makeDb();
    const sql = fakeSql(db);
    recordRunOutcome(sql, entry());
    // Backdate the row past the default 7-day window directly, the same way
    // activity-log.test.ts backdates rows to exercise retention windows.
    db.exec(`UPDATE run_outcomes SET created_at = datetime('now', '-10 days')`);

    const summary = getUsageSummary(sql, { agentName: "agent_default" });
    expect(summary.runCount).toBe(0);
  });

  it("null duration/token fields don't break aggregation", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(
      sql,
      entry({ durationMs: null, inputTokens: null, outputTokens: null, totalTokens: null }),
    );
    const summary = getUsageSummary(sql, { agentName: "agent_default" });
    expect(summary.totalTokens).toBe(0);
    expect(summary.avgDurationMs).toBeNull();
  });
});

describe("getUsageByAgent", () => {
  it("groups runs and distinct end users per agent in one read", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(sql, entry({ agentName: "support", endUserId: "eu1" }));
    recordRunOutcome(sql, entry({ agentName: "support", endUserId: "eu1" }));
    recordRunOutcome(sql, entry({ agentName: "support", endUserId: "eu2" }));
    recordRunOutcome(sql, entry({ agentName: "research", endUserId: null }));

    expect(getUsageByAgent(sql)).toEqual({
      support: { runCount: 3, distinctEndUsers: 2 },
      research: { runCount: 1, distinctEndUsers: 0 },
    });
  });

  it("omits an agent with no runs in the window rather than reporting zero", () => {
    const sql = fakeSql(makeDb());
    expect(getUsageByAgent(sql)).toEqual({});
  });

  it("agrees with the per-agent summary it is a shorthand for", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(sql, entry({ agentName: "support", endUserId: "eu1" }));
    recordRunOutcome(sql, entry({ agentName: "support", endUserId: "eu2" }));
    const one = getUsageSummary(sql, { agentName: "support" });
    const all = getUsageByAgent(sql).support;
    expect(all.runCount).toBe(one.runCount);
    expect(all.distinctEndUsers).toBe(one.distinctEndUsers);
  });
});
