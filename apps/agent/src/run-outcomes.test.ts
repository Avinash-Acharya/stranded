import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { SqlTaggedTemplate } from "./team-agents";
import {
  getEndUserAgentBriefs,
  getUsageByAgent,
  getUsageSummary,
  listEndUserRuns,
  rateRun,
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
      rating        INTEGER,
      rated_at      TEXT,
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
      // An unrated run is the normal case and has to read as zero of
      // zero, never as zero out of one - nobody disliked it.
      ratedCount: 0,
      positiveCount: 0,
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

// ---------------------------------------------------------------------------
// The customer's side of the same table (end-user dashboard, 15 Sep 2026)
//
// `run_outcomes` holds every customer's runs for a team in ONE table, so
// `end_user_id` is the entire tenant boundary on these two reads. There is
// deliberately no unscoped variant of either, and these are the tests that say
// so.

describe("getEndUserAgentBriefs", () => {
  it("groups one customer's runs by agent", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(sql, entry({ agentName: "triage", endUserId: "eu1" }));
    recordRunOutcome(sql, entry({ agentName: "triage", endUserId: "eu1", status: "error" }));
    recordRunOutcome(sql, entry({ agentName: "digest", endUserId: "eu1" }));

    const briefs = getEndUserAgentBriefs(sql, { endUserId: "eu1" });
    const triage = briefs.find((b) => b.agentName === "triage");
    expect(triage).toMatchObject({ runCount: 2, errorCount: 1 });
    expect(briefs.find((b) => b.agentName === "digest")).toMatchObject({
      runCount: 1,
      errorCount: 0,
    });
  });

  it("never counts another customer's runs", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(sql, entry({ agentName: "triage", endUserId: "eu1" }));
    recordRunOutcome(sql, entry({ agentName: "triage", endUserId: "eu2" }));
    recordRunOutcome(sql, entry({ agentName: "triage", endUserId: "eu2" }));
    expect(getEndUserAgentBriefs(sql, { endUserId: "eu1" })[0].runCount).toBe(1);
  });

  it("never counts the builder's own runs, which carry no end-user id", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(sql, entry({ agentName: "triage", endUserId: null }));
    expect(getEndUserAgentBriefs(sql, { endUserId: "eu1" })).toEqual([]);
  });

  it("reports the most recent run per agent, newest agent first", () => {
    const db = makeDb();
    const sql = fakeSql(db);
    recordRunOutcome(sql, entry({ agentName: "old", endUserId: "eu1" }));
    recordRunOutcome(sql, entry({ agentName: "new", endUserId: "eu1" }));
    // recordRunOutcome takes created_at from the column default, so both rows
    // land in the same second - set them apart explicitly rather than sleeping.
    db.exec("UPDATE run_outcomes SET created_at = '2026-09-01 10:00:00' WHERE agent_name = 'old'");
    db.exec("UPDATE run_outcomes SET created_at = '2026-09-14 10:00:00' WHERE agent_name = 'new'");

    const briefs = getEndUserAgentBriefs(sql, { endUserId: "eu1" });
    expect(briefs.map((b) => b.agentName)).toEqual(["new", "old"]);
    expect(briefs[0].lastRunAt).toBe("2026-09-14 10:00:00");
  });

  it("is all-time, not a 7-day window", () => {
    // A customer who uses an agent monthly must not be told they have run it
    // zero times - that reads as broken rather than as quiet.
    const db = makeDb();
    const sql = fakeSql(db);
    recordRunOutcome(sql, entry({ agentName: "monthly", endUserId: "eu1" }));
    db.exec("UPDATE run_outcomes SET created_at = '2025-01-01 00:00:00'");
    expect(getEndUserAgentBriefs(sql, { endUserId: "eu1" })[0].runCount).toBe(1);
  });
});

describe("listEndUserRuns", () => {
  it("returns only this customer's rows", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(sql, entry({ endUserId: "eu1" }));
    recordRunOutcome(sql, entry({ endUserId: "eu2" }));
    recordRunOutcome(sql, entry({ endUserId: null }));
    const runs = listEndUserRuns(sql, { endUserId: "eu1" });
    expect(runs).toHaveLength(1);
    expect(runs[0].end_user_id).toBe("eu1");
  });

  it("narrows to one agent when asked, and spans every agent when not", () => {
    const sql = fakeSql(makeDb());
    recordRunOutcome(sql, entry({ agentName: "triage", endUserId: "eu1" }));
    recordRunOutcome(sql, entry({ agentName: "digest", endUserId: "eu1" }));
    expect(listEndUserRuns(sql, { endUserId: "eu1" })).toHaveLength(2);
    expect(listEndUserRuns(sql, { endUserId: "eu1", agentName: "triage" })).toHaveLength(1);
  });

  it("caps the limit however large a caller asks for", () => {
    const sql = fakeSql(makeDb());
    for (let i = 0; i < 12; i++) recordRunOutcome(sql, entry({ endUserId: "eu1" }));
    expect(listEndUserRuns(sql, { endUserId: "eu1", limit: 5 })).toHaveLength(5);
    expect(listEndUserRuns(sql, { endUserId: "eu1", limit: 10_000 })).toHaveLength(12);
    expect(listEndUserRuns(sql, { endUserId: "eu1", limit: 0 })).toHaveLength(1);
  });
});

describe("rateRun", () => {
  it("records a customer's verdict on their own run", () => {
    const db = makeDb();
    const sql = fakeSql(db);
    recordRunOutcome(sql, entry({ runId: "run-1", endUserId: "eu-1" }));

    expect(rateRun(sql, { endUserId: "eu-1", runId: "run-1", rating: 1 })).toBe(true);

    const [row] = sql<{ rating: number | null; rated_at: string | null }>`
      SELECT rating, rated_at FROM run_outcomes WHERE run_id = ${"run-1"}
    `;
    expect(row.rating).toBe(1);
    expect(row.rated_at).not.toBeNull();
  });

  it("refuses to rate somebody else's run, and says nothing about it", () => {
    // THE TENANT BOUNDARY. The scope is the UPDATE's own WHERE clause, so a
    // run id belonging to another customer cannot be written however it was
    // obtained - and the answer is the same `false` an id that does not
    // exist gets, so the endpoint cannot be used to discover which run ids
    // are real.
    const db = makeDb();
    const sql = fakeSql(db);
    recordRunOutcome(sql, entry({ runId: "run-1", endUserId: "eu-1" }));

    expect(rateRun(sql, { endUserId: "eu-2", runId: "run-1", rating: -1 })).toBe(false);
    expect(rateRun(sql, { endUserId: "eu-2", runId: "does-not-exist", rating: -1 })).toBe(false);

    const [row] = sql<{ rating: number | null }>`
      SELECT rating FROM run_outcomes WHERE run_id = ${"run-1"}
    `;
    expect(row.rating).toBeNull();
  });

  it("lets somebody change their mind, and take it back entirely", () => {
    // An opinion nobody can retract is one they hesitate to give, and
    // hesitation is fatal to the only signal here that cannot be measured.
    const db = makeDb();
    const sql = fakeSql(db);
    recordRunOutcome(sql, entry({ runId: "run-1", endUserId: "eu-1" }));

    rateRun(sql, { endUserId: "eu-1", runId: "run-1", rating: 1 });
    rateRun(sql, { endUserId: "eu-1", runId: "run-1", rating: -1 });
    let [row] = sql<{ rating: number | null; rated_at: string | null }>`
      SELECT rating, rated_at FROM run_outcomes WHERE run_id = ${"run-1"}
    `;
    expect(row.rating).toBe(-1);

    expect(rateRun(sql, { endUserId: "eu-1", runId: "run-1", rating: null })).toBe(true);
    [row] = sql<{ rating: number | null; rated_at: string | null }>`
      SELECT rating, rated_at FROM run_outcomes WHERE run_id = ${"run-1"}
    `;
    expect(row.rating).toBeNull();
    // Cleared, not left pointing at when the retracted opinion was given.
    expect(row.rated_at).toBeNull();
  });

  it("never rates a builder's own run, which has no end user to be", () => {
    // `end_user_id` is NULL for the builder's own instance, and SQL's NULL
    // never equals anything - so the owner's runs are structurally
    // unrateable through this path rather than by a guard someone could
    // forget. That is the right answer twice over: a builder rating their
    // own agent is a marketing claim, not an outcome.
    const db = makeDb();
    const sql = fakeSql(db);
    recordRunOutcome(sql, entry({ runId: "run-owner", endUserId: null }));
    expect(rateRun(sql, { endUserId: "eu-1", runId: "run-owner", rating: 1 })).toBe(false);
  });
});

describe("getUsageSummary's rating counts", () => {
  it("reports the denominator, not only the ratio", () => {
    // "100% positive" over two runs is not a fact about an agent. Any
    // surface showing the ratio without ratedCount is a surface that says
    // it is, so the summary refuses to make that easy.
    const db = makeDb();
    const sql = fakeSql(db);
    recordRunOutcome(sql, entry({ runId: "r1", endUserId: "eu-1" }));
    recordRunOutcome(sql, entry({ runId: "r2", endUserId: "eu-1" }));
    recordRunOutcome(sql, entry({ runId: "r3", endUserId: "eu-2" }));
    rateRun(sql, { endUserId: "eu-1", runId: "r1", rating: 1 });
    rateRun(sql, { endUserId: "eu-2", runId: "r3", rating: -1 });

    const summary = getUsageSummary(sql, { agentName: "agent_default" });
    expect(summary.runCount).toBe(3);
    expect(summary.ratedCount).toBe(2);
    expect(summary.positiveCount).toBe(1);
  });

  it("counts a thumbs-down as rated, not as unrated", () => {
    // `-1` is falsy-adjacent enough that a truthiness check would quietly
    // drop every negative rating - which would turn the ratio into a
    // measure of how many people liked it out of how many people liked it.
    const db = makeDb();
    const sql = fakeSql(db);
    recordRunOutcome(sql, entry({ runId: "r1", endUserId: "eu-1" }));
    rateRun(sql, { endUserId: "eu-1", runId: "r1", rating: -1 });

    const summary = getUsageSummary(sql, { agentName: "agent_default" });
    expect(summary.ratedCount).toBe(1);
    expect(summary.positiveCount).toBe(0);
  });
});

// A refused turn runs against a canned model and used to be recorded as a
// completed run (preview, 26 Sep 2026). onChatResponse is a Durable Object
// hook, so this reads the source the way mcp-server.test.ts does.
describe("a refused turn is not a run", () => {
  const server = readFileSync(new URL("./server.ts", import.meta.url), "utf8");
  it("beforeTurn marks both refusals", () => {
    expect(server).toContain('this._refusedReason = "hourly_cap";');
    expect(server).toContain("this._refusedReason = admission.reason;");
  });
  it("onChatResponse returns before recording an outcome", () => {
    const skip = server.indexOf("if (refusedReason) return;");
    expect(skip).toBeGreaterThan(-1);
    expect(server.indexOf("await team.recordRunOutcome({", skip)).toBeGreaterThan(skip);
    expect(server.lastIndexOf("await team.recordRunOutcome({")).toBeGreaterThan(skip);
  });
});
