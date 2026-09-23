import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import {
  type AgentTaskInput,
  applyConfigPatch,
  buildReplacementTaskRows,
  createFollowupTask,
  MAX_AGENT_TASKS,
  diffProfile,
  diffTasks,
  getAgentProfileRow,
  getAgentTaskRows,
  mergeProfilePatch,
  pauseTaskById,
  replaceAgentTasks,
  rescheduleTaskById,
  resumeTaskById,
  summarizeTasks,
  validateConfigPatch,
  writeAgentProfile,
} from "./agent-config";
import { buildScheduledTasks, type AgentProfileRow, type AgentTaskRow } from "./agent-profile";
import type { SqlTaggedTemplate } from "./team-agents";

// Same node:sqlite-backed stand-in for `this.sql` as team-agents.test.ts -
// this repo's vitest setup has no @cloudflare/vitest-pool-workers, and this
// module's writes (full-replace DELETE+INSERT, an upsert with ON CONFLICT)
// are real SQL behavior worth exercising against a real engine rather than a
// hand-rolled Map.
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

// Same DDL as server.ts's ensureAgentProfileReady() - kept literally in sync
// there rather than shared as a string constant, same reasoning
// team-agents.test.ts's makeDb() documents.
function makeDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE agent_profile (
      id                 INTEGER PRIMARY KEY CHECK (id = 1),
      name               TEXT NOT NULL,
      instructions       TEXT NOT NULL DEFAULT '',
      tools              TEXT NOT NULL DEFAULT '[]',
      enabled_vendors    TEXT NOT NULL DEFAULT '[]',
      model_override     TEXT,
      updated_at         TEXT NOT NULL,
      disabled_mcp_tools TEXT NOT NULL DEFAULT '{}',
      recommended_connections TEXT NOT NULL DEFAULT '[]',
        chat_retention_days INTEGER NOT NULL DEFAULT 0,
      configured_at      TEXT
    )
  `);
  db.exec(`
    CREATE TABLE agent_tasks (
      id              TEXT PRIMARY KEY,
      name            TEXT NOT NULL,
      schedule        TEXT NOT NULL,
      timezone        TEXT NOT NULL DEFAULT 'UTC',
      prompt          TEXT NOT NULL,
      tools           TEXT,
      enabled         INTEGER NOT NULL DEFAULT 1,
      last_run_at     TEXT,
      last_run_status TEXT,
      created_at      TEXT NOT NULL,
      updated_at      TEXT NOT NULL
    )
  `);
  return db;
}

function taskRow(overrides: Partial<AgentTaskRow> = {}): AgentTaskRow {
  return {
    id: "t1",
    name: "Daily digest",
    schedule: "every day at 09:00",
    timezone: "UTC",
    prompt: "do the thing",
    tools: null,
    enabled: 1,
    last_run_at: null,
    last_run_status: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function taskInput(overrides: Partial<AgentTaskInput> = {}): AgentTaskInput {
  return {
    name: "Daily digest",
    schedule: "every day at 09:00",
    timezone: "UTC",
    prompt: "do the thing",
    enabled: true,
    ...overrides,
  };
}

function profileRow(overrides: Partial<AgentProfileRow> = {}): AgentProfileRow {
  return {
    id: 1,
    name: "agent_default",
    end_user_uploads: 0,
    end_user_approval: 1,
    browser_access: "off",
    sandbox_access: 0,
    egress_hosts: null,
    instructions: "be helpful",
    tools: JSON.stringify(["sentry"]),
    enabled_vendors: "[]",
    model_override: null,
    updated_at: "2026-01-01T00:00:00.000Z",
    disabled_mcp_tools: "{}",
    recommended_connections: "[]",
    configured_at: null,
    // Closed by default, exactly as the column's own DEFAULT is - a test row
    // that granted it would be testing a state no agent starts in.
    end_user_schedules: 0,
    end_user_webhooks: 0,
    ...overrides,
  };
}

describe("diffProfile - the Activity log's change summary for a profile write", () => {
  it("reports no change when the written row is byte-identical to before", () => {
    const before = profileRow();
    expect(diffProfile(before, profileRow())).toEqual([]);
  });

  it("reports an instructions change", () => {
    const before = profileRow({ instructions: "be helpful" });
    const after = profileRow({ instructions: "be extra nice" });
    expect(diffProfile(before, after)).toEqual(["instructions updated"]);
  });

  it("reports added and removed tool ids together", () => {
    const before = profileRow({ tools: JSON.stringify(["sentry"]) });
    const after = profileRow({ tools: JSON.stringify(["imap"]) });
    expect(diffProfile(before, after)).toEqual(["tools +imap -sentry"]);
  });

  it("treats a null `before` (first-ever profile write) as an empty starting point", () => {
    const after = profileRow({ instructions: "be helpful", tools: JSON.stringify(["sentry"]) });
    expect(diffProfile(null, after)).toEqual(["instructions updated", "tools +sentry"]);
  });

  it("combines an instructions change and a tools change into two parts", () => {
    const before = profileRow({ instructions: "old", tools: JSON.stringify(["sentry"]) });
    const after = profileRow({ instructions: "new", tools: JSON.stringify(["imap"]) });
    expect(diffProfile(before, after)).toEqual(["instructions updated", "tools +imap -sentry"]);
  });
});

describe("diffTasks - the Activity log's change summary for a tasks write", () => {
  it("reports no change when the replacement rows exactly match what existed", () => {
    const rows = [taskRow({ id: "t1" })];
    expect(diffTasks(rows, rows)).toEqual([]);
  });

  it("reports a newly added task by name", () => {
    const existing = [taskRow({ id: "t1", name: "Daily digest" })];
    const next = [...existing, taskRow({ id: "t2", name: "Weekly summary" })];
    expect(diffTasks(existing, next)).toEqual(["1 task added (Weekly summary)"]);
  });

  it("reports a removed task by name", () => {
    const existing = [taskRow({ id: "t1", name: "Daily digest" }), taskRow({ id: "t2", name: "Weekly summary" })];
    const next = [taskRow({ id: "t1", name: "Daily digest" })];
    expect(diffTasks(existing, next)).toEqual(["1 task removed (Weekly summary)"]);
  });

  it("reports an updated task (schedule change) by name, distinct from added/removed", () => {
    const existing = [taskRow({ id: "t1", name: "Daily digest", schedule: "every day at 09:00" })];
    const next = [taskRow({ id: "t1", name: "Daily digest", schedule: "every day at 17:30" })];
    expect(diffTasks(existing, next)).toEqual(["1 task updated (Daily digest)"]);
  });

  it("combines added, updated, and removed in one summary", () => {
    const existing = [
      taskRow({ id: "t1", name: "Keep same" }),
      taskRow({ id: "t2", name: "Will change", enabled: 1 }),
      taskRow({ id: "t3", name: "Will be removed" }),
    ];
    const next = [
      taskRow({ id: "t1", name: "Keep same" }),
      taskRow({ id: "t2", name: "Will change", enabled: 0 }),
      taskRow({ id: "t4", name: "Brand new" }),
    ];
    expect(diffTasks(existing, next)).toEqual([
      "1 task added (Brand new)",
      "1 task updated (Will change)",
      "1 task removed (Will be removed)",
    ]);
  });
});

describe("validateConfigPatch", () => {
  it("accepts an empty patch", () => {
    expect(validateConfigPatch({})).toEqual({ ok: true });
  });

  it("accepts a profile-only patch", () => {
    expect(validateConfigPatch({ profile: { instructions: "be nice", tools: ["imap"] } })).toEqual({
      ok: true,
    });
  });

  it("rejects profile.tools that isn't an array of strings", () => {
    const result = validateConfigPatch({ profile: { tools: [1, 2] as unknown as string[] } });
    expect(result.ok).toBe(false);
  });

  // KB §14c item 7: a hallucinated tool id (e.g. "bash", proposed for a
  // "watch for errors" request with no real tool wired to match) used to
  // write clean and only get silently dropped later at resolveTools() read
  // time - leaving the agent with zero real tools and no error anywhere.
  // This is the fix, checked at the same PATCH gate a bad schedule already
  // goes through.
  it("rejects profile.tools containing an id outside the real tool catalog", () => {
    const result = validateConfigPatch({ profile: { tools: ["imap", "bash"] } });
    expect(result).toEqual({
      ok: false,
      error: expect.stringContaining("bash"),
    });
  });

  it("rejects a task's tools override containing an unknown id", () => {
    const result = validateConfigPatch({
      tasks: [taskInput({ tools: ["not-a-real-tool"] })],
    });
    expect(result).toEqual({
      ok: false,
      error: expect.stringContaining("not-a-real-tool"),
    });
  });

  it("accepts a task's tools override of null (explicitly inherit agent_profile.tools)", () => {
    const result = validateConfigPatch({ tasks: [taskInput({ tools: null })] });
    expect(result).toEqual({ ok: true });
  });

  it("rejects a malformed schedule and names the offending task", () => {
    const result = validateConfigPatch({
      tasks: [taskInput({ name: "Sentry triage digest", schedule: "tomorrow-ish" })],
    });
    expect(result).toEqual({
      ok: false,
      error: expect.stringContaining('task "Sentry triage digest"'),
    });
  });

  it("accepts a well-formed tasks array", () => {
    const result = validateConfigPatch({
      tasks: [taskInput(), taskInput({ name: "Weekly roundup", schedule: "every week on monday at 08:00" })],
    });
    expect(result).toEqual({ ok: true });
  });

  it("rejects a task missing a name", () => {
    const result = validateConfigPatch({ tasks: [taskInput({ name: "" })] });
    expect(result.ok).toBe(false);
  });

  it("rejects a task missing enabled", () => {
    const result = validateConfigPatch({
      tasks: [{ ...taskInput(), enabled: undefined as unknown as boolean }],
    });
    expect(result.ok).toBe(false);
  });
});

describe("mergeProfilePatch", () => {
  it("fills defaults when no current row exists yet", () => {
    const merged = mergeProfilePatch(null, { instructions: "be nice" }, "agent_default", "2026-01-01T00:00:00.000Z");
    expect(merged).toMatchObject({
      id: 1,
      name: "agent_default",
      instructions: "be nice",
      model_override: null,
    });
    expect(JSON.parse(merged.tools)).toEqual([]); // DEFAULT_PROFILE_TOOL_IDS - no tool assumed
  });

  it("leaves an unpatched field (tools) untouched when only instructions is patched", () => {
    const current = {
      id: 1,
      name: "agent_default",
      instructions: "old instructions",
      tools: JSON.stringify(["sentry", "extra"]),
      enabled_vendors: JSON.stringify(["github"]),
      model_override: "claude-sonnet-5",
      updated_at: "2026-01-01T00:00:00.000Z",
      disabled_mcp_tools: "{}",
      recommended_connections: "[]",
      configured_at: null,
    };
    const merged = mergeProfilePatch(current, { instructions: "new instructions" }, "agent_default", "now");
    expect(merged.instructions).toBe("new instructions");
    expect(merged.tools).toBe(current.tools);
    expect(merged.enabled_vendors).toBe(current.enabled_vendors); // never touched by this patch shape
    expect(merged.model_override).toBe("claude-sonnet-5"); // never touched by this patch shape
  });
});

describe("buildReplacementTaskRows", () => {
  it("assigns a generated id to a brand-new task", () => {
    const rows = buildReplacementTaskRows([], [taskInput({ name: "New task" })], "now", () => "generated-id");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "generated-id", name: "New task", created_at: "now", updated_at: "now" });
    expect(rows[0].last_run_at).toBeNull();
  });

  it("preserves created_at/last_run_at/last_run_status for an input whose id matches an existing row", () => {
    const existing = [
      taskRow({ id: "t1", last_run_at: "2026-01-05T00:00:00.000Z", last_run_status: "ok", created_at: "2026-01-01T00:00:00.000Z" }),
    ];
    const rows = buildReplacementTaskRows(
      existing,
      [taskInput({ id: "t1", schedule: "every day at 17:30" })],
      "2026-01-06T00:00:00.000Z",
      () => "unused",
    );
    expect(rows[0]).toMatchObject({
      id: "t1",
      schedule: "every day at 17:30",
      last_run_at: "2026-01-05T00:00:00.000Z",
      last_run_status: "ok",
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-06T00:00:00.000Z",
    });
  });

  it("treats a stale/unmatched id as a brand-new task rather than throwing", () => {
    const rows = buildReplacementTaskRows(
      [],
      [taskInput({ id: "does-not-exist" })],
      "now",
      () => "generated-id",
    );
    expect(rows[0].id).toBe("does-not-exist"); // client-supplied id is honored when there's nothing to collide with
    expect(rows[0].created_at).toBe("now");
    expect(rows[0].last_run_at).toBeNull();
  });

  it("maps enabled boolean to the SQLite 0/1 the column expects", () => {
    const rows = buildReplacementTaskRows([], [taskInput({ enabled: false })], "now", () => "id");
    expect(rows[0].enabled).toBe(0);
  });

  it("tools: undefined keeps the existing override, null clears it, an array sets it", () => {
    const existing = [taskRow({ id: "t1", tools: JSON.stringify(["sentry"]) })];
    const kept = buildReplacementTaskRows(existing, [taskInput({ id: "t1" })], "now", () => "id");
    expect(kept[0].tools).toBe(JSON.stringify(["sentry"]));

    const cleared = buildReplacementTaskRows(existing, [taskInput({ id: "t1", tools: null })], "now", () => "id");
    expect(cleared[0].tools).toBeNull();

    const set = buildReplacementTaskRows(existing, [taskInput({ id: "t1", tools: ["other"] })], "now", () => "id");
    expect(set[0].tools).toBe(JSON.stringify(["other"]));
  });
});

describe("summarizeTasks", () => {
  it("taskCount counts every row, scheduleSummary is null when nothing is enabled", () => {
    expect(summarizeTasks([taskRow({ enabled: 0 })])).toEqual({ taskCount: 1, scheduleSummary: null });
  });

  it("scheduleSummary is exactly the one enabled task's schedule when there's only one", () => {
    expect(summarizeTasks([taskRow({ schedule: "every day at 09:00" })])).toEqual({
      taskCount: 1,
      scheduleSummary: "every day at 09:00",
    });
  });

  it("scheduleSummary names the first schedule plus a count of the rest when there are several", () => {
    const rows = [
      taskRow({ id: "a", schedule: "every day at 09:00" }),
      taskRow({ id: "b", schedule: "every week on monday at 08:00" }),
      taskRow({ id: "c", schedule: "every 30 minutes" }),
    ];
    expect(summarizeTasks(rows)).toEqual({ taskCount: 3, scheduleSummary: "every day at 09:00 +2 more" });
  });
});

describe("SQL CRUD against a real embedded SQLite (agent_profile / agent_tasks)", () => {
  it("writeAgentProfile upserts the single id=1 row", () => {
    const sql = fakeSql(makeDb());
    expect(getAgentProfileRow(sql)).toBeNull();
    writeAgentProfile(sql, {
      id: 1,
      name: "agent_default",
      instructions: "v1",
      tools: JSON.stringify(["sentry"]),
      enabled_vendors: JSON.stringify([]),
      model_override: null,
      updated_at: "t1",
      disabled_mcp_tools: "{}",
      recommended_connections: "[]",
      configured_at: null,
    });
    expect(getAgentProfileRow(sql)?.instructions).toBe("v1");
    writeAgentProfile(sql, {
      id: 1,
      name: "agent_default",
      instructions: "v2",
      tools: JSON.stringify(["sentry"]),
      enabled_vendors: JSON.stringify([]),
      model_override: null,
      updated_at: "t2",
      disabled_mcp_tools: "{}",
      recommended_connections: "[]",
      configured_at: null,
    });
    expect(getAgentProfileRow(sql)?.instructions).toBe("v2");
  });

  it("replaceAgentTasks fully replaces the table contents", () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "old" })]);
    expect(getAgentTaskRows(sql).map((r) => r.id)).toEqual(["old"]);
    replaceAgentTasks(sql, [taskRow({ id: "new-a" }), taskRow({ id: "new-b" })]);
    expect(getAgentTaskRows(sql).map((r) => r.id).sort()).toEqual(["new-a", "new-b"]);
  });
});

describe("applyConfigPatch - the write path + Global Constraint 6 (reconcile)", () => {
  it("rejects a malformed schedule and leaves agent_tasks completely unchanged (no partial write)", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1", schedule: "every day at 09:00" })]);
    const reconcile = vi.fn(async () => {});

    const result = await applyConfigPatch(
      { sql, reconcile, now: () => "2026-02-01T00:00:00.000Z", genId: () => "new-id" },
      "agent_default",
      { tasks: [taskInput({ id: "t1", name: "Sentry triage digest", schedule: "tomorrow-ish" })] },
    );

    expect(result).toEqual({ ok: false, error: expect.stringContaining('task "Sentry triage digest"') });
    expect(reconcile).not.toHaveBeenCalled();
    const rows = getAgentTaskRows(sql);
    expect(rows).toHaveLength(1);
    expect(rows[0].schedule).toBe("every day at 09:00"); // untouched
  });

  it("rejects the whole request when one task among several is malformed - none of them get written", async () => {
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});

    const result = await applyConfigPatch(
      { sql, reconcile, now: () => "now", genId: () => "id" },
      "agent_default",
      {
        tasks: [
          taskInput({ name: "Good task", schedule: "every day at 09:00" }),
          taskInput({ name: "Bad task", schedule: "not-a-schedule" }),
        ],
      },
    );

    expect(result.ok).toBe(false);
    expect(reconcile).not.toHaveBeenCalled();
    expect(getAgentTaskRows(sql)).toHaveLength(0); // neither task was written
  });

  it(
    "a valid schedule change: reconcile is invoked exactly once, the row is persisted with the new " +
      "schedule, and - the plan's central proof point - the rows in place at the moment reconcile runs " +
      "produce a ThinkScheduledTask (via agent-profile.ts's own buildScheduledTasks, the exact function " +
      "getScheduledTasks() uses in production) reflecting the NEW schedule, not the old one",
    async () => {
      const sql = fakeSql(makeDb());
      replaceAgentTasks(sql, [taskRow({ id: "t1", schedule: "every day at 09:00", timezone: "UTC" })]);

      // Captured by reading the live table *inside* the reconcile callback -
      // this is what proves reconciliation happens against the
      // already-written new value, not a stale in-memory copy: if the write
      // and the reconcile call were ever reordered (or the write dropped),
      // this snapshot would show the OLD schedule instead.
      let snapshotAtReconcile: ReturnType<typeof buildScheduledTasks> | null = null;
      const reconcile = vi.fn(async () => {
        const rowsNow = getAgentTaskRows(sql);
        snapshotAtReconcile = buildScheduledTasks(rowsNow, ["sentry"], {
          checkCredentials: async () => true,
          submit: async () => {},
        });
      });

      const result = await applyConfigPatch(
        { sql, reconcile, now: () => "2026-02-01T00:00:00.000Z", genId: () => "unused" },
        "agent_default",
        {
          tasks: [taskInput({ id: "t1", name: "Daily digest", schedule: "every day at 17:30", timezone: "UTC" })],
        },
      );

      expect(result).toEqual({
        ok: true,
        taskCount: 1,
        scheduleSummary: "every day at 17:30",
        // A tasks-only patch leaves no profile row, so there is nothing to
        // derive a purpose from - null, never an invented placeholder.
        purpose: null,
        changeSummary: "1 task updated (Daily digest)",
      });
      expect(reconcile).toHaveBeenCalledTimes(1);

      expect(snapshotAtReconcile).not.toBeNull();
      const armed = snapshotAtReconcile!.t1;
      expect(armed).toMatchObject({ schedule: "every day at 17:30", timezone: "UTC" });
      expect(armed.schedule).not.toBe("every day at 09:00"); // the next occurrence is NOT computed from the old value

      const persisted = getAgentTaskRows(sql);
      expect(persisted).toHaveLength(1);
      expect(persisted[0].schedule).toBe("every day at 17:30");
    },
  );

  it("a profile-only patch never calls reconcile - there is nothing scheduled to reconcile", async () => {
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});
    const result = await applyConfigPatch(
      { sql, reconcile, now: () => "now", genId: () => "id" },
      "agent_default",
      { profile: { instructions: "be extra nice" } },
    );
    expect(result.ok).toBe(true);
    expect(reconcile).not.toHaveBeenCalled();
    expect(getAgentProfileRow(sql)?.instructions).toBe("be extra nice");
  });

  it("a combined profile + tasks patch calls reconcile exactly once, and both writes land", async () => {
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});
    const result = await applyConfigPatch(
      { sql, reconcile, now: () => "now", genId: () => "id" },
      "agent_default",
      {
        profile: { instructions: "be nice", tools: ["imap"] },
        tasks: [taskInput({ name: "New task" })],
      },
    );
    expect(result.ok).toBe(true);
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(getAgentProfileRow(sql)?.instructions).toBe("be nice");
    expect(getAgentTaskRows(sql)).toHaveLength(1);
  });

  it("an empty patch (no profile, no tasks) is a no-op that still succeeds and never reconciles", async () => {
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});
    const result = await applyConfigPatch(
      { sql, reconcile, now: () => "now", genId: () => "id" },
      "agent_default",
      {},
    );
    expect(result).toEqual({
      ok: true,
      taskCount: 0,
      scheduleSummary: null,
      purpose: null,
      changeSummary: null,
    });
    expect(reconcile).not.toHaveBeenCalled();
  });

  it("replacing agent_tasks with an empty array clears every task and still reconciles once", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1" })]);
    const reconcile = vi.fn(async () => {});
    const result = await applyConfigPatch(
      { sql, reconcile, now: () => "now", genId: () => "id" },
      "agent_default",
      { tasks: [] },
    );
    expect(result).toEqual({
      ok: true,
      taskCount: 0,
      scheduleSummary: null,
      purpose: null,
      changeSummary: "1 task removed (Daily digest)",
    });
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(getAgentTaskRows(sql)).toHaveLength(0);
  });
});

// server.ts's getAgentEditConfig() (the GET read path behind `/agents/:name`)
// is a plain SELECT with no seed call of any kind - no code path seeds a
// default task for any agent any more (agent-profile.ts no longer has one to
// call). This suite can't exercise server.ts's getAgentEditConfig() directly
// (no DO runtime in this repo's vitest setup - see agent-config.ts's own
// header comment) so it proves the invariant at the layer that IS testable:
// reading agent_tasks after a legitimate PATCH tasks: [] must be
// side-effect-free, and must leave the registry summary matching storage.
describe("read path must not resurrect a deliberately emptied task list", () => {
  it("after PATCH tasks: [] reaches zero tasks, a plain read stays at zero and never reinserts a task", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1" })]);
    const reconcile = vi.fn(async () => {});

    // A team deliberately clears every task - a real, legitimate zero-task
    // state (proven reachable by the "replacing agent_tasks with an empty
    // array" test above).
    const patchResult = await applyConfigPatch(
      { sql, reconcile, now: () => "now", genId: () => "id" },
      "agent_default",
      { tasks: [] },
    );
    expect(patchResult).toEqual({
      ok: true,
      taskCount: 0,
      scheduleSummary: null,
      purpose: null,
      changeSummary: "1 task removed (Daily digest)",
    });

    // The read path (getAgentEditConfig()) does nothing but a plain SELECT
    // (this same getAgentTaskRows helper). Reading twice must be idempotent:
    // a read-triggered write would show a row appearing after the "GET".
    expect(getAgentTaskRows(sql)).toHaveLength(0);
    expect(getAgentTaskRows(sql)).toHaveLength(0); // reading is not a write

    // The registry summary computed at PATCH time must still match what's
    // actually in storage after the GET.
    expect(summarizeTasks(getAgentTaskRows(sql))).toEqual({ taskCount: 0, scheduleSummary: null });
  });
});

describe("pauseTaskById / resumeTaskById - a scheduled task managing its own enabled flag", () => {
  it("pauseTaskById disables the row and reconciles", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1", name: "Check Sentry Errors", enabled: 1 })]);
    const reconcile = vi.fn(async () => {});

    const result = await pauseTaskById({ sql, reconcile, now: () => "2026-02-01T00:00:00.000Z" }, "t1");

    expect(result).toEqual({ ok: true, taskId: "t1", taskName: "Check Sentry Errors" });
    expect(reconcile).toHaveBeenCalledTimes(1);
    const row = getAgentTaskRows(sql)[0];
    expect(row.enabled).toBe(0);
    expect(row.updated_at).toBe("2026-02-01T00:00:00.000Z");
  });

  it("pauseTaskById is idempotent - pausing an already-paused task is a no-op, not an error, and skips reconcile", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1", name: "Check Sentry Errors", enabled: 0 })]);
    const reconcile = vi.fn(async () => {});

    const result = await pauseTaskById({ sql, reconcile, now: () => "now" }, "t1");

    expect(result).toEqual({ ok: true, taskId: "t1", taskName: "Check Sentry Errors" });
    expect(reconcile).not.toHaveBeenCalled();
  });

  it("pauseTaskById errors on an id that doesn't exist without touching other rows", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1", enabled: 1 })]);
    const reconcile = vi.fn(async () => {});

    const result = await pauseTaskById({ sql, reconcile, now: () => "now" }, "missing");

    expect(result).toEqual({ ok: false, error: "task not found" });
    expect(reconcile).not.toHaveBeenCalled();
    expect(getAgentTaskRows(sql)[0].enabled).toBe(1);
  });

  it("pauseTaskById only pauses the targeted row, leaving a second task's own schedule untouched", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [
      taskRow({ id: "t1", name: "Task one", enabled: 1 }),
      taskRow({ id: "t2", name: "Task two", enabled: 1 }),
    ]);
    const reconcile = vi.fn(async () => {});

    await pauseTaskById({ sql, reconcile, now: () => "now" }, "t1");

    const rows = getAgentTaskRows(sql);
    expect(rows.find((r) => r.id === "t1")?.enabled).toBe(0);
    expect(rows.find((r) => r.id === "t2")?.enabled).toBe(1);
  });

  it("resumeTaskById re-enables a paused row and reconciles", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1", name: "Check Sentry Errors", enabled: 0 })]);
    const reconcile = vi.fn(async () => {});

    const result = await resumeTaskById({ sql, reconcile, now: () => "now" }, "t1");

    expect(result).toEqual({ ok: true, taskId: "t1", taskName: "Check Sentry Errors" });
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(getAgentTaskRows(sql)[0].enabled).toBe(1);
  });
});

describe("rescheduleTaskById", () => {
  it("updates schedule and timezone, then reconciles", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1", schedule: "every 1 minutes", timezone: "UTC" })]);
    const reconcile = vi.fn(async () => {});

    const result = await rescheduleTaskById(
      { sql, reconcile, now: () => "now" },
      "t1",
      "every 2 hours",
      "America/New_York",
    );

    expect(result).toEqual({
      ok: true,
      taskId: "t1",
      taskName: "Daily digest",
      schedule: "every 2 hours",
      timezone: "America/New_York",
    });
    expect(reconcile).toHaveBeenCalledTimes(1);
    const row = getAgentTaskRows(sql)[0];
    expect(row.schedule).toBe("every 2 hours");
    expect(row.timezone).toBe("America/New_York");
  });

  it("keeps the existing timezone when none is given", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1", timezone: "America/New_York" })]);
    const reconcile = vi.fn(async () => {});

    const result = await rescheduleTaskById({ sql, reconcile, now: () => "now" }, "t1", "every 2 hours");

    expect(result).toEqual(
      expect.objectContaining({ ok: true, timezone: "America/New_York" }),
    );
  });

  it("rejects a malformed schedule and writes nothing", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1", schedule: "every 1 minutes" })]);
    const reconcile = vi.fn(async () => {});

    const result = await rescheduleTaskById({ sql, reconcile, now: () => "now" }, "t1", "whenever");

    expect(result.ok).toBe(false);
    expect(reconcile).not.toHaveBeenCalled();
    expect(getAgentTaskRows(sql)[0].schedule).toBe("every 1 minutes");
  });
});

describe("MAX_AGENT_TASKS", () => {
  it("stays under what the team's hourly trigger budget can absorb", () => {
    // 200 fires/hour shared across the team (TEAM_WEBHOOK_FIRES_PER_HOUR),
    // 6 fires/hour per task at the 10-minute floor. If this ever inverts, one
    // agent's schedules can starve every other trigger on the team - which is
    // the arithmetic the cap was derived from, so assert it rather than the
    // number.
    expect(MAX_AGENT_TASKS * 6).toBeLessThan(200);
  });

  it("refuses a replace that would blow past the ceiling", () => {
    const tasks = Array.from({ length: MAX_AGENT_TASKS + 1 }, (_, i) =>
      taskInput({ name: `Task ${i}` }),
    );
    const result = validateConfigPatch({ tasks });
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toContain(String(MAX_AGENT_TASKS));
  });

  it("allows exactly the ceiling", () => {
    const tasks = Array.from({ length: MAX_AGENT_TASKS }, (_, i) => taskInput({ name: `Task ${i}` }));
    expect(validateConfigPatch({ tasks })).toEqual({ ok: true });
  });

  it("stops the TOOL path too, which is the one a model can reach", () => {
    // createFollowupTask is `create_followup_task`, callable by the agent
    // itself on text that may have come off a web page. A cap enforced only
    // on the edit form is a cap that the loop shape it exists to stop routes
    // straight around.
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});
    const deps = { sql, reconcile, now: () => "now", genId: () => crypto.randomUUID() };

    return (async () => {
      for (let i = 0; i < MAX_AGENT_TASKS; i++) {
        const ok = await createFollowupTask(deps, {
          name: `Task ${i}`,
          schedule: "every day at 09:00",
          prompt: "check",
        });
        expect(ok.ok).toBe(true);
      }
      const overflow = await createFollowupTask(deps, {
        name: "One too many",
        schedule: "every day at 09:00",
        prompt: "check",
      });
      expect(overflow.ok).toBe(false);
      expect(getAgentTaskRows(sql)).toHaveLength(MAX_AGENT_TASKS);
    })();
  });
});

describe("createFollowupTask", () => {
  it("inserts a new task with tools forced to NULL (inherits agent_profile.tools) and reconciles", async () => {
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});

    const result = await createFollowupTask(
      { sql, reconcile, now: () => "2026-02-01T00:00:00.000Z", genId: () => "new-id" },
      { name: "Resume monitoring", schedule: "every day at 09:00", prompt: "call resume_task on t1" },
    );

    expect(result).toEqual({ ok: true, taskId: "new-id", taskName: "Resume monitoring" });
    expect(reconcile).toHaveBeenCalledTimes(1);
    const row = getAgentTaskRows(sql)[0];
    expect(row.tools).toBeNull();
    expect(row.enabled).toBe(1);
    expect(row.timezone).toBe("UTC");
  });

  it("defaults enabled to true, but honors an explicit false", async () => {
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});

    await createFollowupTask(
      { sql, reconcile, now: () => "now", genId: () => "id" },
      { name: "Later check", schedule: "every day at 09:00", prompt: "check again", enabled: false },
    );

    expect(getAgentTaskRows(sql)[0].enabled).toBe(0);
  });

  it("rejects a malformed schedule and writes nothing", async () => {
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});

    const result = await createFollowupTask(
      { sql, reconcile, now: () => "now", genId: () => "id" },
      { name: "Later check", schedule: "not-a-schedule", prompt: "check again" },
    );

    expect(result.ok).toBe(false);
    expect(reconcile).not.toHaveBeenCalled();
    expect(getAgentTaskRows(sql)).toHaveLength(0);
  });

  it("rejects a missing name or prompt", async () => {
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});
    const deps = { sql, reconcile, now: () => "now", genId: () => "id" };

    expect(
      (await createFollowupTask(deps, { name: "  ", schedule: "every day at 09:00", prompt: "x" })).ok,
    ).toBe(false);
    expect(
      (await createFollowupTask(deps, { name: "x", schedule: "every day at 09:00", prompt: "  " })).ok,
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// configured_at — "has a row" is not "has been configured" (Sep 2026)
//
// The bug this pins: creating an agent on a team with more than one saved LLM
// key ran setLlmCredentialId, which wrote an agent_profile row with empty
// instructions. Every "is this agent unconfigured?" check read row-existence,
// so it went false, builder mode never engaged, the setup chat had an ordinary
// conversation instead of proposing a config, and the agent was left with no
// instructions and nothing on screen explaining why.
//
// Only mergeProfilePatch may stamp configured_at. These tests fail against the
// old behaviour, where a model-choice write was indistinguishable from a real
// configuration.
describe("configured_at distinguishes a configured agent from one that merely has a row", () => {
  const NOW = "2026-09-08T12:00:00.000Z";

  it("is null on a row written by a model choice, so the agent is still unconfigured", () => {
    const sql = fakeSql(makeDb());
    // Exactly what setLlmCredentialId does: carry everything through, set the
    // model, never stamp configured_at.
    writeAgentProfile(sql, {
      id: 1,
      name: "researcher",
      instructions: "",
      tools: JSON.stringify([]),
      enabled_vendors: JSON.stringify([]),
      model_override: "cfg_sonnet_max",
      updated_at: NOW,
      disabled_mcp_tools: "{}",
      recommended_connections: "[]",
      configured_at: null,
    });

    const row = getAgentProfileRow(sql);
    expect(row).not.toBeNull();
    expect(row?.model_override).toBe("cfg_sonnet_max");
    // The row exists, which is what the old check looked at...
    // ...but nobody configured anything, which is what actually matters.
    expect(row?.configured_at).toBeNull();
  });

  it("is stamped by mergeProfilePatch, the one path a real save takes", () => {
    const merged = mergeProfilePatch(null, { instructions: "Watch invoices." }, "researcher", NOW);
    expect(merged.configured_at).toBe(NOW);
  });

  it("survives a model change made after configuration", () => {
    const sql = fakeSql(makeDb());
    writeAgentProfile(sql, mergeProfilePatch(null, { instructions: "Watch." }, "a", NOW));

    // Later: a human picks a different key. setLlmCredentialId carries
    // configured_at through rather than clearing it - otherwise changing the
    // model would drop a working agent back into builder mode.
    const current = getAgentProfileRow(sql);
    writeAgentProfile(sql, {
      ...current!,
      model_override: "cfg_other",
      updated_at: "2026-09-09T00:00:00.000Z",
      configured_at: current?.configured_at ?? null,
    });

    expect(getAgentProfileRow(sql)?.configured_at).toBe(NOW);
  });

  it("keeps the first-configured timestamp across later edits", () => {
    const first = mergeProfilePatch(null, { instructions: "v1" }, "a", NOW);
    const second = mergeProfilePatch(first, { instructions: "v2" }, "a", "2026-10-01T00:00:00.000Z");
    expect(second.configured_at).toBe(NOW);
    expect(second.updated_at).toBe("2026-10-01T00:00:00.000Z");
  });

  it("a deliberately blank but configured agent is still configured", () => {
    // The distinction the old row-existence check was reaching for, and the
    // one case it actually got right - preserved here.
    const blank = mergeProfilePatch(null, { instructions: "" }, "a", NOW);
    expect(blank.instructions).toBe("");
    expect(blank.configured_at).toBe(NOW);
  });
});

describe("applyConfigPatch carries the purpose to the registry", () => {
  it("derives it from the instructions it just wrote", async () => {
    const sql = fakeSql(makeDb());
    const result = await applyConfigPatch(
      { sql, reconcile: vi.fn(async () => {}), now: () => "now", genId: () => "id" },
      "agent_default",
      {
        profile: {
          instructions: `Chase overdue invoices.

Always be polite.`,
        },
      },
    );
    expect(result.ok && result.purpose).toBe("Chase overdue invoices.");
  });

  it("still reports the current purpose when the patch only touched tasks", () => {
    // Re-read rather than taken from the merged profile: a tasks-only patch
    // never builds one, and reporting null there would blank a purpose the
    // agent still has.
    const sql = fakeSql(makeDb());
    return applyConfigPatch(
      { sql, reconcile: vi.fn(async () => {}), now: () => "now", genId: () => "id" },
      "agent_default",
      { profile: { instructions: "Chase overdue invoices." } },
    ).then(() =>
      applyConfigPatch(
        { sql, reconcile: vi.fn(async () => {}), now: () => "now", genId: () => "id" },
        "agent_default",
        { tasks: [] },
      ).then((result) => {
        expect(result.ok && result.purpose).toBe("Chase overdue invoices.");
      }),
    );
  });
});
