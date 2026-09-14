import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { applyConfigPatch, getAgentProfileRow, getAgentTaskRows } from "../agent-config";
import type { SqlTaggedTemplate } from "../team-agents";
import {
  proposeConfigInputSchema,
  proposeConfigTool,
  type ProposeConfigInput,
  withProposeConfigIfLive,
} from "./propose-config";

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

// Same DDL as server.ts's ensureAgentProfileReady() - kept literally in sync
// there rather than shared as a string constant, same reasoning
// agent-config.test.ts's makeDb() documents.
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
      configured_at      TEXT,
      profile_version    INTEGER NOT NULL DEFAULT 1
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

function validProposal(overrides: Partial<ProposeConfigInput> = {}): ProposeConfigInput {
  return {
    instructions: "Watch for production outages and summarize them daily.",
    tools: ["imap"],
    tasks: [
      {
        name: "Nightly sweep",
        schedule: "every day at 09:00",
        timezone: "UTC",
        prompt: "Check unread mail and summarize the top items.",
        enabled: true,
      },
    ],
    ...overrides,
  };
}

describe("proposeConfigInputSchema", () => {
  it("accepts a well-formed proposal for an existing agent", () => {
    const parsed = proposeConfigInputSchema.safeParse(validProposal());
    expect(parsed.success).toBe(true);
  });

  // 9 Sep 2026: there is no `name` field and there must not be one. The
  // schema is what generates the tool's JSON schema for the provider, so
  // its absence here is the whole enforcement - a model cannot propose
  // "create an agent called X", which is what used to POST a second agent
  // on Confirm and fail outright on a team at its plan ceiling. Zod strips
  // unknown keys, so a stray one is dropped rather than echoed onward.
  it("has no `name` field, and strips one that arrives anyway", () => {
    expect("name" in proposeConfigInputSchema.shape).toBe(false);
    const parsed = proposeConfigInputSchema.safeParse({
      ...validProposal(),
      name: "Sentry Watcher",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data).not.toHaveProperty("name");
  });

  it("rejects a task missing required fields", () => {
    const parsed = proposeConfigInputSchema.safeParse({
      instructions: "x",
      tools: [],
      tasks: [{ name: "incomplete" }],
    });
    expect(parsed.success).toBe(false);
  });

  // Live-caught 8 Sep 2026: instructions/tools/tasks used to be required at
  // the schema level, which means the provider's own tool-call validation
  // (not ours - the JSON schema sent to the model is generated from this
  // shape) rejects a call that omits them before execute() ever runs. A
  // model that jumps to propose_config on a bare greeting, with nothing to
  // propose yet, got that rejection surfaced verbatim as the assistant's
  // reply in production. These three fields are optional here specifically
  // so that call parses successfully and reaches execute(), which is what
  // turns it into a recoverable tool result instead of a hard failure.
  it("accepts a call with instructions/tools/tasks entirely omitted", () => {
    const parsed = proposeConfigInputSchema.safeParse({});
    expect(parsed.success).toBe(true);
  });
});

// The one hard security requirement this task exists to enforce (KB §16):
// this directly exercises the exact function server.ts's getTools() defers
// to, so it proves the real gating decision, not just that a config flag
// exists somewhere.
describe("withProposeConfigIfLive - the currentRunKind security gate", () => {
  it("excludes propose_config when currentRunKind is 'scheduled'", () => {
    const tools = withProposeConfigIfLive({ someOtherTool: {} as never }, "scheduled", undefined);
    expect(tools).not.toHaveProperty("propose_config");
    expect(tools).toHaveProperty("someOtherTool"); // other tools are untouched
  });

  it("includes propose_config when both run-kinds are unset (a live chat turn)", () => {
    const tools = withProposeConfigIfLive({}, undefined, undefined);
    expect(tools).toHaveProperty("propose_config");
    expect(tools.propose_config).toBe(proposeConfigTool);
  });

  // Final whole-branch review finding 2: runApprovedTurn (an owner/admin's
  // immediate run_agent MCP call, or a member's request post-approval) is a
  // second unattended-turn path this gate must also cover - it sets the
  // SQL-backed approvedRunKind, not the plain scheduled one.
  it("excludes propose_config when approvedRunKind is 'approved', even with scheduledRunKind unset", () => {
    const tools = withProposeConfigIfLive({ someOtherTool: {} as never }, undefined, "approved");
    expect(tools).not.toHaveProperty("propose_config");
    expect(tools).toHaveProperty("someOtherTool");
  });

  it("excludes propose_config when both run-kinds somehow indicate an unattended turn", () => {
    const tools = withProposeConfigIfLive({}, "scheduled", "approved");
    expect(tools).not.toHaveProperty("propose_config");
  });
});

// Proves the tool's execute is a pure echo - never writes, never derives a
// different shape than what was proposed. The actual write only happens
// when the confirm-card PATCHes Task 6's route, tested below.
describe("proposeConfigTool.execute", () => {
  it("returns the proposed input unchanged - no write, no transformation", async () => {
    const input = validProposal();
    const output = await proposeConfigTool.execute?.(
      input,
      { toolCallId: "call_1", messages: [] } as never,
    );
    expect(output).toEqual(input);
  });

  // The other half of the 8 Sep 2026 fix: a call with nothing real to
  // propose (all three empty/omitted) doesn't echo back a blank proposal -
  // it returns a distinct `incomplete` result the model can react to on its
  // next turn, and the client (propose-config-card.tsx's callers) knows to
  // skip rendering a confirm-card for this shape.
  it("returns an incomplete result for a call with nothing real to propose", async () => {
    const output = await proposeConfigTool.execute?.(
      { instructions: "", tools: [], tasks: [] },
      { toolCallId: "call_2", messages: [] } as never,
    );
    expect(output).toEqual({ incomplete: true, reason: expect.any(String) });
  });

  it("still treats a real proposal with no tasks and no tools as complete", async () => {
    const output = await proposeConfigTool.execute?.(
      { instructions: "Watch for production outages.", tools: [], tasks: [] },
      { toolCallId: "call_3", messages: [] } as never,
    );
    expect(output).toEqual({
      instructions: "Watch for production outages.",
      tools: [],
      tasks: [],
    });
  });
});

// Brief's verification bullet: "a propose_config call with a schedule that
// fails Task 6's validator, confirmed via the chat surface, produces the
// plain rejection message and no write". propose_config's tasks shape is
// 1:1 with ConfigPatchBody's `tasks` (agent-config.ts) - the confirm-card
// sends the tool's proposed `instructions`/`tools`/`tasks` straight through
// to the PATCH route unchanged, so exercising applyConfigPatch with a
// propose_config-shaped payload here is exactly what that round trip does,
// without needing a DO runtime or an HTTP layer.
describe("a propose_config proposal with an invalid schedule, applied via Task 6's write path", () => {
  it("is rejected with a plain error naming the task, and writes nothing at all", async () => {
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});
    const proposal = validProposal({
      tasks: [
        {
          name: "Nightly sweep",
          schedule: "sometime later, probably",
          timezone: "UTC",
          prompt: "Check for unresolved Sentry issues.",
          enabled: true,
        },
      ],
    });

    const result = await applyConfigPatch(
      { sql, reconcile, now: () => "2026-02-01T00:00:00.000Z", genId: () => "new-id" },
      "agent_default",
      {
        profile: { instructions: proposal.instructions, tools: proposal.tools },
        tasks: proposal.tasks,
      },
    );

    expect(result).toEqual({
      ok: false,
      error: expect.stringContaining('task "Nightly sweep"'),
    });
    expect(reconcile).not.toHaveBeenCalled();
    // Not a silent no-op and not a crash: nothing was written at all,
    // including the profile half of the same patch (validate-then-write-all,
    // per agent-config.ts's applyConfigPatch doc comment).
    expect(getAgentProfileRow(sql)).toBeNull();
    expect(getAgentTaskRows(sql)).toHaveLength(0);
  });

  // KB §14c item 7: proves the fix end-to-end for a real propose_config-
  // shaped payload, not just validateConfigPatch's own unit tests - a
  // hallucinated tool id like "bash" is rejected at the same confirm-card
  // PATCH a bad schedule already goes through, before anything is written.
  it("a proposal naming a tool id outside the real catalog is rejected, and writes nothing", async () => {
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});
    const proposal = validProposal({ tools: ["imap", "bash"] });

    const result = await applyConfigPatch(
      { sql, reconcile, now: () => "now", genId: () => "id" },
      "agent_default",
      {
        profile: { instructions: proposal.instructions, tools: proposal.tools },
        tasks: proposal.tasks,
      },
    );

    expect(result).toEqual({ ok: false, error: expect.stringContaining("bash") });
    expect(reconcile).not.toHaveBeenCalled();
    expect(getAgentProfileRow(sql)).toBeNull();
    expect(getAgentTaskRows(sql)).toHaveLength(0);
  });

  it("a well-formed proposal writes cleanly and reconciles once", async () => {
    const sql = fakeSql(makeDb());
    const reconcile = vi.fn(async () => {});
    const proposal = validProposal();

    const result = await applyConfigPatch(
      { sql, reconcile, now: () => "now", genId: () => "id" },
      "agent_default",
      {
        profile: { instructions: proposal.instructions, tools: proposal.tools },
        tasks: proposal.tasks,
      },
    );

    expect(result.ok).toBe(true);
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(getAgentProfileRow(sql)?.instructions).toBe(proposal.instructions);
    expect(getAgentTaskRows(sql)).toHaveLength(1);
  });
});
