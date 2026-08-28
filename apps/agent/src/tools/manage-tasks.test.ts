import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { getAgentTaskRows, replaceAgentTasks } from "../agent-config";
import { buildScheduledTasks, type AgentTaskRow } from "../agent-profile";
import type { SqlTaggedTemplate } from "../team-agents";
import { buildTaskManagementTools, withTaskManagementIfRunningATask } from "./manage-tasks";

// Same node:sqlite-backed stand-in for `this.sql` as agent-config.test.ts -
// this repo's vitest setup has no @cloudflare/vitest-pool-workers.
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
    name: "Check Sentry Errors",
    schedule: "every 1 minutes",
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

function makeDeps(sql: SqlTaggedTemplate) {
  return {
    sql,
    reconcile: vi.fn(async () => {}),
    now: () => "2026-02-01T00:00:00.000Z",
    genId: () => "new-id",
  };
}

// The security gate this toolset exists to have (mirrors propose-config.test.ts's
// "the currentRunKind security gate" suite, opposite direction): reachable
// only while a task run is actually in progress.
describe("withTaskManagementIfRunningATask - the currentTaskId gate", () => {
  const deps = makeDeps((() => []) as SqlTaggedTemplate);

  it("excludes every self-management tool when no task is running (plain chat)", () => {
    const tools = withTaskManagementIfRunningATask({ someOtherTool: {} as never }, deps, undefined);
    expect(tools).not.toHaveProperty("pause_task");
    expect(tools).not.toHaveProperty("resume_task");
    expect(tools).not.toHaveProperty("reschedule_task");
    expect(tools).not.toHaveProperty("create_followup_task");
    expect(tools).toHaveProperty("someOtherTool");
  });

  it("includes all four tools while a task run is in progress", () => {
    const tools = withTaskManagementIfRunningATask({}, deps, "t1");
    expect(tools).toHaveProperty("pause_task");
    expect(tools).toHaveProperty("resume_task");
    expect(tools).toHaveProperty("reschedule_task");
    expect(tools).toHaveProperty("create_followup_task");
  });
});

describe("buildTaskManagementTools - end to end against a real embedded SQLite", () => {
  it("pause_task defaults to the currently-running task and drops it from what the harness will re-arm", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1" })]);
    const deps = makeDeps(sql);
    const tools = buildTaskManagementTools(deps, "t1");

    const output = await tools.pause_task.execute?.(
      { reason: "found a new error" },
      { toolCallId: "call_1", messages: [] } as never,
    );

    expect(output).toEqual({
      ok: true,
      taskId: "t1",
      taskName: "Check Sentry Errors",
      reason: "found a new error",
    });
    const scheduled = buildScheduledTasks(getAgentTaskRows(sql), [], {
      checkCredentials: async () => true,
      submit: async () => {},
    });
    expect(scheduled).toEqual({});
  });

  it("pause_task can target a different task on the same agent via an explicit taskId", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [
      taskRow({ id: "t1", name: "Running task" }),
      taskRow({ id: "t2", name: "Sibling task" }),
    ]);
    const deps = makeDeps(sql);
    const tools = buildTaskManagementTools(deps, "t1");

    await tools.pause_task.execute?.({ taskId: "t2" }, { toolCallId: "call_1", messages: [] } as never);

    const rows = getAgentTaskRows(sql);
    expect(rows.find((r) => r.id === "t1")?.enabled).toBe(1); // untouched - the running task itself
    expect(rows.find((r) => r.id === "t2")?.enabled).toBe(0);
  });

  it("resume_task re-enables a paused task by id", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1" }), taskRow({ id: "t2", enabled: 0 })]);
    const deps = makeDeps(sql);
    // Simulates a follow-up task (currently running as "t1") resuming the
    // task that spawned it ("t2").
    const tools = buildTaskManagementTools(deps, "t1");

    const output = await tools.resume_task.execute?.(
      { taskId: "t2" },
      { toolCallId: "call_1", messages: [] } as never,
    );

    expect(output).toEqual({ ok: true, taskId: "t2", taskName: "Check Sentry Errors", reason: null });
    expect(getAgentTaskRows(sql).find((r) => r.id === "t2")?.enabled).toBe(1);
  });

  it("reschedule_task changes the running task's own schedule/timezone", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1", schedule: "every 1 minutes", timezone: "UTC" })]);
    const deps = makeDeps(sql);
    const tools = buildTaskManagementTools(deps, "t1");

    const output = await tools.reschedule_task.execute?.(
      { schedule: "every 2 hours" },
      { toolCallId: "call_1", messages: [] } as never,
    );

    expect(output).toEqual({
      ok: true,
      taskId: "t1",
      taskName: "Check Sentry Errors",
      schedule: "every 2 hours",
      timezone: "UTC",
    });
  });

  it("reschedule_task rejects a malformed schedule string", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1" })]);
    const deps = makeDeps(sql);
    const tools = buildTaskManagementTools(deps, "t1");

    const output = await tools.reschedule_task.execute?.(
      { schedule: "whenever" },
      { toolCallId: "call_1", messages: [] } as never,
    );

    expect((output as { ok: boolean }).ok).toBe(false);
  });

  it("create_followup_task inserts a new row that always inherits agent tools (never settable here)", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1" })]);
    const deps = makeDeps(sql);
    const tools = buildTaskManagementTools(deps, "t1");

    const output = await tools.create_followup_task.execute?.(
      { name: "Resume monitoring", schedule: "every day at 09:00", prompt: "call resume_task on t1" },
      { toolCallId: "call_1", messages: [] } as never,
    );

    expect(output).toEqual({ ok: true, taskId: "new-id", taskName: "Resume monitoring" });
    const created = getAgentTaskRows(sql).find((r) => r.id === "new-id");
    expect(created?.tools).toBeNull();
  });
});
