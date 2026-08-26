import { describe, expect, it, vi } from "vitest";
import {
  type AgentTaskRow,
  buildScheduledTasks,
  buildTaskMessageWithKnowledge,
  DEFAULT_TASK_PROMPT,
  DEFAULT_TASK_SCHEDULE,
  DEFAULT_TASK_TIMEZONE,
  enabledVendorIdsFromRow,
  estimateTokens,
  extractSearchKeywords,
  llmCredentialIdFromRow,
  parseToolIds,
  profileToolIdsFromRow,
  requiredCredentialProviders,
  resolveTools,
  seedDefaultTaskIfEmpty,
  shouldSeedDefaultTask,
} from "./agent-profile";
import { buildToolSet } from "./tools/registry";
import { sentryTool } from "./tools/sentry";
import type { TeamDO } from "./team";

// Minimal stand-in for a `DurableObjectStub<TeamDO>` - only the RPC methods
// buildToolSet/getScheduledTasks actually call, same spirit as
// mcp-oauth-provider.test.ts's fakeStorage().
function fakeTeamStub(credentials: Record<string, string | null>): DurableObjectStub<TeamDO> {
  return {
    getCredential: (provider: string) => Promise.resolve(credentials[provider] ?? null),
  } as unknown as DurableObjectStub<TeamDO>;
}

function taskRow(overrides: Partial<AgentTaskRow> = {}): AgentTaskRow {
  return {
    id: "task_1",
    name: "Custom task",
    schedule: "every 30 minutes",
    timezone: "America/New_York",
    prompt: "Do the thing.",
    tools: null,
    enabled: 1,
    last_run_at: null,
    last_run_status: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("seedDefaultTaskIfEmpty (brief item 2: seed-on-empty)", () => {
  it("seeds exactly the one default row when agent_tasks is empty (brand-new agent, first read)", () => {
    const seeded = seedDefaultTaskIfEmpty([], "task_new", "2026-08-20T09:00:00.000Z");
    expect(seeded).toHaveLength(1);
    expect(seeded[0]).toMatchObject({
      id: "task_new",
      name: "Sentry triage digest",
      schedule: DEFAULT_TASK_SCHEDULE,
      timezone: DEFAULT_TASK_TIMEZONE,
      prompt: DEFAULT_TASK_PROMPT,
      tools: null,
      enabled: 1,
    });
    // Global Constraint 3: the seeded schedule string must match Think's
    // DSL grammar exactly - "every day at HH:mm".
    expect(seeded[0].schedule).toBe("every day at 09:00");
  });

  it("does not re-seed when a row already exists, even a disabled/custom one", () => {
    const existing = [taskRow({ id: "existing", name: "Something else" })];
    const seeded = seedDefaultTaskIfEmpty(existing, "task_new", "2026-08-20T09:00:00.000Z");
    expect(seeded).toBe(existing);
    expect(seeded).toHaveLength(1);
    expect(seeded[0].id).toBe("existing");
  });
});

describe("shouldSeedDefaultTask (Task 9 fix: seed-on-empty must be primary-only)", () => {
  it("is true for the primary agent's own name", () => {
    expect(shouldSeedDefaultTask("agent_default")).toBe(true);
  });

  it("is false for a freshly created secondary agent's name - the bug this task fixes", () => {
    // Before this fix, ensureDefaultTaskSeeded (server.ts) had no
    // agent-name check at all, so a brand-new secondary agent created via
    // this task's own "+ New agent" flow silently got the same daily
    // Sentry digest the primary agent gets - contradicting the brief's own
    // verification requirement ("confirm it starts empty - no default
    // Sentry task, that's only for the primary agent").
    expect(shouldSeedDefaultTask("invoice-watcher")).toBe(false);
    expect(shouldSeedDefaultTask("second-agent")).toBe(false);
  });
});

describe("agent_profile.tools -> tool set (brief item 3)", () => {
  it("defaults to [\"sentry\"] when no agent_profile row exists yet", () => {
    expect(profileToolIdsFromRow(null)).toEqual(["sentry"]);
  });

  it("reads a stored agent_profile.tools = [\"sentry\"] and produces a tool set containing the Sentry tool", () => {
    const profileRow = {
      id: 1,
      name: "agent_default",
      instructions: "",
      tools: JSON.stringify(["sentry"]),
      enabled_vendors: JSON.stringify([]),
      model_override: null,
      updated_at: "2026-08-20T00:00:00.000Z",
    };
    const toolIds = profileToolIdsFromRow(profileRow);
    expect(toolIds).toEqual(["sentry"]);

    const tools = resolveTools(toolIds);
    expect(tools).toEqual([sentryTool]);

    const toolSet = buildToolSet(fakeTeamStub({ sentry: "creds" }), tools);
    expect(Object.keys(toolSet)).toContain("sentry_list_issues");
  });

  it("falls back to the default id list on malformed JSON rather than throwing", () => {
    expect(parseToolIds("not json", ["sentry"])).toEqual(["sentry"]);
  });
});

describe("agent_profile.enabled_vendors (Final verdict on tool connectivity, Aug 2026)", () => {
  it("defaults to an empty list when no agent_profile row exists yet", () => {
    expect(enabledVendorIdsFromRow(null)).toEqual([]);
  });

  it("defaults to an empty list for a row whose column is empty, not the bucket-A tools default", () => {
    const row = {
      id: 1,
      name: "agent_default",
      instructions: "",
      tools: JSON.stringify(["sentry"]),
      enabled_vendors: JSON.stringify([]),
      model_override: null,
      updated_at: "2026-08-20T00:00:00.000Z",
    };
    expect(enabledVendorIdsFromRow(row)).toEqual([]);
  });

  it("reads a stored list back", () => {
    const row = {
      id: 1,
      name: "agent_default",
      instructions: "",
      tools: JSON.stringify(["sentry"]),
      enabled_vendors: JSON.stringify(["github"]),
      model_override: null,
      updated_at: "2026-08-20T00:00:00.000Z",
    };
    expect(enabledVendorIdsFromRow(row)).toEqual(["github"]);
    expect(parseToolIds("{}", ["sentry"])).toEqual(["sentry"]);
  });

  it("drops unknown tool ids instead of throwing", () => {
    expect(resolveTools(["sentry", "not-a-real-tool"])).toEqual([sentryTool]);
  });
});

describe("llmCredentialIdFromRow (per-agent model selection)", () => {
  it("defaults to the team's default LLM credential id when no agent_profile row exists yet", () => {
    expect(llmCredentialIdFromRow(null)).toBe("llm");
  });

  it("defaults to the team's default id when model_override is null", () => {
    const row = {
      id: 1,
      name: "agent_default",
      instructions: "",
      tools: JSON.stringify(["sentry"]),
      enabled_vendors: JSON.stringify([]),
      model_override: null,
      updated_at: "2026-08-20T00:00:00.000Z",
    };
    expect(llmCredentialIdFromRow(row)).toBe("llm");
  });

  it("reads a stored named-config override back", () => {
    const row = {
      id: 1,
      name: "agent_default",
      instructions: "",
      tools: JSON.stringify(["sentry"]),
      enabled_vendors: JSON.stringify([]),
      model_override: "llm:groq-fast",
      updated_at: "2026-08-20T00:00:00.000Z",
    };
    expect(llmCredentialIdFromRow(row)).toBe("llm:groq-fast");
  });
});

describe("buildScheduledTasks (brief item 2: agent_tasks -> ThinkScheduledTasks)", () => {
  it("maps a wall-clock agent_tasks row to a matching ThinkScheduledTasks entry, schedule/timezone unchanged", () => {
    const rows = [
      taskRow({ id: "task_b", schedule: "every week on monday at 08:00", timezone: "Europe/London" }),
    ];
    const tasks = buildScheduledTasks(rows, ["sentry"], {
      checkCredentials: async () => true,
      submit: async () => {},
    });

    expect(Object.keys(tasks)).toEqual(["task_b"]);
    expect(tasks.task_b).toMatchObject({
      schedule: "every week on monday at 08:00",
      timezone: "Europe/London",
    });
    expect(tasks.task_b.retry).toEqual({ maxAttempts: 3 });
  });

  // Bug found via live verification against a real wrangler-dev Durable
  // Object (this repo has no @cloudflare/vitest-pool-workers, so no unit
  // test alone could have caught this): Think's real parser throws
  // "Interval schedules cannot specify a timezone" the moment it tries to
  // reconcile an interval-form schedule that carries one - which every row
  // did, since `agent_tasks.timezone` is a NOT NULL column. This test
  // existed before the fix and asserted the *old, broken* behavior
  // ("timezone passed through unchanged" for "every 30 minutes") - it never
  // caught the bug because it only ever checked the returned object's
  // shape, never exercised Think's actual parser.
  it("omits timezone for an interval schedule, even though the stored row always has one (Think would otherwise reject it)", () => {
    const rows = [taskRow({ id: "task_a", schedule: "every 30 minutes", timezone: "America/New_York" })];
    const tasks = buildScheduledTasks(rows, ["sentry"], {
      checkCredentials: async () => true,
      submit: async () => {},
    });

    expect(Object.keys(tasks)).toEqual(["task_a"]);
    expect(tasks.task_a.schedule).toBe("every 30 minutes");
    expect(tasks.task_a.timezone).toBeUndefined();
  });

  it("excludes disabled rows from the returned schedule", () => {
    const rows = [taskRow({ id: "off", enabled: 0 })];
    const tasks = buildScheduledTasks(rows, ["sentry"], {
      checkCredentials: async () => true,
      submit: async () => {},
    });
    expect(Object.keys(tasks)).toHaveLength(0);
  });

  it("the default seeded row produces a matching ThinkScheduledTasks entry", () => {
    const rows = seedDefaultTaskIfEmpty([], "task_default", "2026-08-20T09:00:00.000Z");
    const tasks = buildScheduledTasks(rows, ["sentry"], {
      checkCredentials: async () => true,
      submit: async () => {},
    });
    expect(Object.keys(tasks)).toEqual(["task_default"]);
    expect(tasks.task_default).toMatchObject({
      schedule: "every day at 09:00",
      timezone: "UTC",
    });
  });

  it("skips a scheduled run (no submit call) when a required credential is missing - the per-row guard", async () => {
    const rows = [taskRow({ tools: null })];
    const submit = vi.fn(async () => {});
    const tasks = buildScheduledTasks(rows, ["sentry"], {
      // Simulates a team with an LLM key but no Sentry credential yet.
      checkCredentials: async (providers) => !providers.includes("sentry"),
      submit,
    });
    await tasks.task_1.handler?.({} as never);
    expect(submit).not.toHaveBeenCalled();
  });

  it("runs the row's prompt via submit once every required credential is present", async () => {
    const rows = [taskRow({ id: "task_ok", prompt: "run this exact prompt" })];
    const submit = vi.fn(async () => {});
    const tasks = buildScheduledTasks(rows, ["sentry"], {
      checkCredentials: async () => true,
      submit,
    });
    await tasks.task_ok.handler?.({} as never);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(rows[0]);
  });
});

describe("requiredCredentialProviders", () => {
  it("always requires \"llm\" plus each resolved tool's credentialProvider", () => {
    const row = taskRow({ tools: null });
    expect(requiredCredentialProviders(row, ["sentry"])).toEqual(
      expect.arrayContaining(["llm", "sentry"]),
    );
  });

  it("uses the row's own tools override instead of the profile default when set", () => {
    const row = taskRow({ tools: JSON.stringify([]) });
    expect(requiredCredentialProviders(row, ["sentry"])).toEqual(["llm"]);
  });
});

// Row 13 of the memory build-out: deterministic pre-search's pure half.
describe("extractSearchKeywords", () => {
  it("drops short words and stopwords, keeps significant content words", () => {
    const keywords = extractSearchKeywords(DEFAULT_TASK_PROMPT);
    expect(keywords).toContain("sentry");
    expect(keywords).toContain("frequency");
    expect(keywords).not.toContain("the");
    expect(keywords).not.toContain("issues"); // stopword: too generic for this domain
  });

  it("dedupes and caps at `max`", () => {
    const text = "alpha alpha bravo charlie delta echo foxtrot golf hotel india";
    expect(extractSearchKeywords(text, 3)).toEqual(["alpha", "bravo", "charlie"]);
  });

  it("returns an empty array for text with nothing but short/stop words", () => {
    expect(extractSearchKeywords("do it now")).toEqual([]);
  });
});

describe("buildTaskMessageWithKnowledge", () => {
  it("returns the prompt unchanged when nothing was found", () => {
    expect(buildTaskMessageWithKnowledge("check sentry", null)).toBe("check sentry");
  });

  it("never fabricates an absence claim for a null result", () => {
    // Row 13's specific safety requirement: no "nothing found" preamble,
    // since that kind of absence statement can later be mistaken for a
    // durable fact by extraction (memory.ts) if the model echoes it back.
    const result = buildTaskMessageWithKnowledge(DEFAULT_TASK_PROMPT, null);
    expect(result).toBe(DEFAULT_TASK_PROMPT);
    expect(result.toLowerCase()).not.toContain("nothing found");
    expect(result.toLowerCase()).not.toContain("no relevant");
  });

  it("prepends retrieved knowledge ahead of the original prompt when present", () => {
    const result = buildTaskMessageWithKnowledge("check sentry", "[node_1]\nKnown noise.");
    expect(result).toContain("[node_1]\nKnown noise.");
    expect(result.indexOf("Known noise")).toBeLessThan(result.indexOf("check sentry"));
    expect(result).toContain("do not restate it back as if it were new information");
  });
});

describe("estimateTokens", () => {
  it("returns 0 for empty input", () => {
    expect(estimateTokens("")).toBe(0);
  });

  it("takes the max of the char-based and word-based estimates", () => {
    // Dense, no-whitespace content: char/4 dominates (0 words -> word
    // estimate is 0).
    expect(estimateTokens("aaaaaaaaaaaaaaaaaaaa")).toBe(Math.ceil(20 / 4));
    // Long natural-language prose: word*1.3 dominates over char/4.
    const prose = "the quick brown fox jumps over the lazy dog ".repeat(5).trim();
    const words = prose.split(/\s+/).length;
    expect(estimateTokens(prose)).toBe(Math.ceil(words * 1.3));
    expect(words * 1.3).toBeGreaterThan(prose.length / 4);
  });

  it("agrees with the SDK's own estimate on a representative knowledge block", () => {
    // Same formula as node_modules/agents/dist/compaction-helpers-*.js's
    // estimateStringTokens (not exported, replicated here on purpose - see
    // estimateTokens's own comment) - this pins the two to actually agree
    // on a real shape of input, not just isolated char/word cases.
    const block = "[sentry_ignore_node1]\nNODE-1 is known noise, the team decided to ignore it.";
    const charEstimate = block.length / 4;
    const wordEstimate = block.split(/\s+/).filter(Boolean).length * 1.3;
    expect(estimateTokens(block)).toBe(Math.ceil(Math.max(charEstimate, wordEstimate)));
  });
});
