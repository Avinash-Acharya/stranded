import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { getAgentTaskRows, replaceAgentTasks } from "../agent-config";
import { buildScheduledTasks, type AgentTaskRow } from "../agent-profile";
import type { SqlTaggedTemplate } from "../team-agents";
import { buildPauseTaskTool, pauseTaskInputSchema, withPauseTaskIfRunningATask } from "./pause-task";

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

// The security gate this tool exists to have (mirrors propose-config.test.ts's
// "the currentRunKind security gate" suite, opposite direction): reachable
// only while a task run is actually in progress.
describe("withPauseTaskIfRunningATask - the currentTaskId gate", () => {
  const deps = { sql: (() => []) as SqlTaggedTemplate, reconcile: vi.fn(async () => {}), now: () => "now" };

  it("excludes pause_task when no task is running (plain chat, taskId undefined)", () => {
    const tools = withPauseTaskIfRunningATask({ someOtherTool: {} as never }, deps, undefined);
    expect(tools).not.toHaveProperty("pause_task");
    expect(tools).toHaveProperty("someOtherTool");
  });

  it("includes pause_task while a task run is in progress", () => {
    const tools = withPauseTaskIfRunningATask({}, deps, "t1");
    expect(tools).toHaveProperty("pause_task");
  });
});

describe("pauseTaskInputSchema", () => {
  it("accepts no arguments at all - reason is optional", () => {
    expect(pauseTaskInputSchema.safeParse({}).success).toBe(true);
  });

  it("accepts a reason string", () => {
    expect(pauseTaskInputSchema.safeParse({ reason: "found an error" }).success).toBe(true);
  });
});

describe("buildPauseTaskTool - end to end against a real embedded SQLite", () => {
  it("disables the bound task, reconciles once, and the row drops out of buildScheduledTasks", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1" })]);
    const reconcile = vi.fn(async () => {});
    const toolInstance = buildPauseTaskTool({ sql, reconcile, now: () => "2026-02-01T00:00:00.000Z" }, "t1");

    const output = await toolInstance.execute?.(
      { reason: "found a new error" },
      { toolCallId: "call_1", messages: [] } as never,
    );

    expect(output).toEqual({ ok: true, taskName: "Check Sentry Errors", reason: "found a new error" });
    expect(reconcile).toHaveBeenCalledTimes(1);

    // Not just a flag flip somewhere - the row genuinely drops out of what
    // the harness will re-arm an alarm for (agent-profile.ts's own mapper).
    const scheduled = buildScheduledTasks(getAgentTaskRows(sql), [], {
      checkCredentials: async () => true,
      submit: async () => {},
    });
    expect(scheduled).toEqual({});
  });

  it("never accepts a task id from its own input - always pauses the task it was bound to at construction", async () => {
    const sql = fakeSql(makeDb());
    replaceAgentTasks(sql, [taskRow({ id: "t1" }), taskRow({ id: "t2", name: "Other task" })]);
    const reconcile = vi.fn(async () => {});
    const toolInstance = buildPauseTaskTool({ sql, reconcile, now: () => "now" }, "t1");

    // Even if a caller smuggled a "taskId" into the input, the schema
    // doesn't declare that field, and execute() never reads it - only the
    // `taskId` bound in buildPauseTaskTool's own closure is ever used.
    await toolInstance.execute?.(
      { reason: "x", taskId: "t2" } as never,
      { toolCallId: "call_1", messages: [] } as never,
    );

    const rows = getAgentTaskRows(sql);
    expect(rows.find((r) => r.id === "t1")?.enabled).toBe(0);
    expect(rows.find((r) => r.id === "t2")?.enabled).toBe(1);
  });
});
