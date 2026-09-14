import { describe, expect, it, vi } from "vitest";
import {
  type AgentProfileRow,
  type AgentTaskRow,
  AGENT_PURPOSE_MAX_LENGTH,
  agentPurpose,
  buildScheduledTasks,
  buildTaskMessageWithKnowledge,
  cloneProfileForNewInstance,
  disabledMcpToolsFromRow,
  enabledVendorIdsFromRow,
  estimateTokens,
  extractSearchKeywords,
  llmCredentialIdFromRow,
  mergeProfileResync,
  parseToolIds,
  profileResyncPatch,
  profileToolIdsFromRow,
  requiredCredentialProviders,
  resolveTools,
} from "./agent-profile";
import { buildToolSet } from "./tools/registry";
import { imapTool } from "./tools/imap";
import type { TeamDO } from "./team";

// Realistic sample prompt text for the pure-function tests below
// (extractSearchKeywords, buildTaskMessageWithKnowledge) - a real task's
// prompt, not anything the product seeds automatically (agent-profile.ts no
// longer ships a default task or a default tool for any agent).
const SAMPLE_TASK_PROMPT =
  "This is a scheduled daily check, not a user request. Look up the " +
  "team's unresolved Sentry issues sorted by frequency. Before writing " +
  "the digest, search the team's knowledge for each issue by title or " +
  "keyword - the knowledge block only shows a count until you search it, " +
  "so you must call search_context yourself, it will not appear on its " +
  "own. If the team has already noted an issue as noise, already fixed, " +
  "or otherwise handled, say so instead of just repeating the raw Sentry " +
  "fields. Then give a short digest of the top ones (title, how often, " +
  "how many users affected). If there are none, or no Sentry project is " +
  "connected yet, say so in one sentence - don't pad it out.";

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

describe("agent_profile.tools -> tool set (brief item 3)", () => {
  it("defaults to an empty list when no agent_profile row exists yet - no tool is assumed", () => {
    expect(profileToolIdsFromRow(null)).toEqual([]);
  });

  it("reads a stored agent_profile.tools = [\"imap\"] and produces a tool set containing the IMAP tool", () => {
    const profileRow = {
      id: 1,
      name: "agent_default",
      instructions: "",
      tools: JSON.stringify(["imap"]),
      enabled_vendors: JSON.stringify([]),
      model_override: null,
      updated_at: "2026-08-20T00:00:00.000Z",
      disabled_mcp_tools: "{}",
      recommended_connections: "[]",
      configured_at: null,
      profile_version: 1,
    };
    const toolIds = profileToolIdsFromRow(profileRow);
    expect(toolIds).toEqual(["imap"]);

    const tools = resolveTools(toolIds);
    expect(tools).toEqual([imapTool]);

    const toolSet = buildToolSet(fakeTeamStub({ imap: "creds" }), tools);
    expect(Object.keys(toolSet)).toContain("imap_list_unread");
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
      disabled_mcp_tools: "{}",
      recommended_connections: "[]",
      configured_at: null,
      profile_version: 1,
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
      disabled_mcp_tools: "{}",
      recommended_connections: "[]",
      configured_at: null,
      profile_version: 1,
    };
    expect(enabledVendorIdsFromRow(row)).toEqual(["github"]);
    expect(parseToolIds("{}", ["sentry"])).toEqual(["sentry"]);
  });

  it("drops unknown tool ids instead of throwing", () => {
    expect(resolveTools(["imap", "not-a-real-tool"])).toEqual([imapTool]);
  });
});

describe("disabledMcpToolsFromRow (live-caught bloat investigation, Aug 2026)", () => {
  it("defaults to an empty map when no agent_profile row exists yet", () => {
    expect(disabledMcpToolsFromRow(null)).toEqual({});
  });

  it("defaults to an empty map for a row whose column is empty", () => {
    const row = {
      id: 1,
      name: "agent_default",
      instructions: "",
      tools: JSON.stringify(["sentry"]),
      enabled_vendors: JSON.stringify(["github"]),
      model_override: null,
      updated_at: "2026-08-20T00:00:00.000Z",
      disabled_mcp_tools: "{}",
      recommended_connections: "[]",
      configured_at: null,
      profile_version: 1,
    };
    expect(disabledMcpToolsFromRow(row)).toEqual({});
  });

  it("reads a stored per-vendor denylist back", () => {
    const row = {
      id: 1,
      name: "agent_default",
      instructions: "",
      tools: JSON.stringify(["sentry"]),
      enabled_vendors: JSON.stringify(["github"]),
      model_override: null,
      updated_at: "2026-08-20T00:00:00.000Z",
      disabled_mcp_tools: JSON.stringify({ github: ["delete_repo", "create_gist"] }),
      recommended_connections: "[]",
      configured_at: null,
      profile_version: 1,
    };
    expect(disabledMcpToolsFromRow(row)).toEqual({ github: ["delete_repo", "create_gist"] });
  });

  it("falls back to an empty map on malformed JSON rather than throwing", () => {
    const row = {
      id: 1,
      name: "agent_default",
      instructions: "",
      tools: "[]",
      enabled_vendors: "[]",
      model_override: null,
      updated_at: "2026-08-20T00:00:00.000Z",
      disabled_mcp_tools: "not json",
      recommended_connections: "[]",
      configured_at: null,
      profile_version: 1,
    };
    expect(disabledMcpToolsFromRow(row)).toEqual({});
  });

  it("falls back to an empty map on well-formed JSON of the wrong shape (e.g. an array)", () => {
    const row = {
      id: 1,
      name: "agent_default",
      instructions: "",
      tools: "[]",
      enabled_vendors: "[]",
      model_override: null,
      updated_at: "2026-08-20T00:00:00.000Z",
      disabled_mcp_tools: JSON.stringify(["github"]),
      recommended_connections: "[]",
      configured_at: null,
      profile_version: 1,
    };
    expect(disabledMcpToolsFromRow(row)).toEqual({});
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
      disabled_mcp_tools: "{}",
      recommended_connections: "[]",
      configured_at: null,
      profile_version: 1,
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
      disabled_mcp_tools: "{}",
      recommended_connections: "[]",
      configured_at: null,
      profile_version: 1,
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

  it("a daily wall-clock row produces a matching ThinkScheduledTasks entry", () => {
    const rows = [taskRow({ id: "task_daily", schedule: "every day at 09:00", timezone: "UTC" })];
    const tasks = buildScheduledTasks(rows, ["sentry"], {
      checkCredentials: async () => true,
      submit: async () => {},
    });
    expect(Object.keys(tasks)).toEqual(["task_daily"]);
    expect(tasks.task_daily).toMatchObject({
      schedule: "every day at 09:00",
      timezone: "UTC",
    });
  });

  it("skips a scheduled run (no submit call) when a required credential is missing - the per-row guard", async () => {
    const rows = [taskRow({ tools: null })];
    const submit = vi.fn(async () => {});
    const tasks = buildScheduledTasks(rows, ["imap"], {
      // Simulates a team with an LLM key but no IMAP credential yet.
      checkCredentials: async (providers) => !providers.includes("imap"),
      submit,
    });
    await tasks.task_1.handler?.({} as never);
    expect(submit).not.toHaveBeenCalled();
  });

  it("runs the row's prompt via submit once every required credential is present", async () => {
    const rows = [taskRow({ id: "task_ok", prompt: "run this exact prompt" })];
    const submit = vi.fn(async () => {});
    const tasks = buildScheduledTasks(rows, ["imap"], {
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
    expect(requiredCredentialProviders(row, ["imap"])).toEqual(
      expect.arrayContaining(["llm", "imap"]),
    );
  });

  it("uses the row's own tools override instead of the profile default when set", () => {
    const row = taskRow({ tools: JSON.stringify([]) });
    expect(requiredCredentialProviders(row, ["imap"])).toEqual(["llm"]);
  });
});

// Row 13 of the memory build-out: deterministic pre-search's pure half.
describe("extractSearchKeywords", () => {
  it("drops short words and stopwords, keeps significant content words", () => {
    const keywords = extractSearchKeywords(SAMPLE_TASK_PROMPT);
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
    const result = buildTaskMessageWithKnowledge(SAMPLE_TASK_PROMPT, null);
    expect(result).toBe(SAMPLE_TASK_PROMPT);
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

describe("agentPurpose", () => {
  it("takes the first line, which is where an instruction block says what it is for", () => {
    expect(
      agentPurpose("Chase overdue invoices.\n\nAlways be polite. Never threaten legal action."),
    ).toBe("Chase overdue invoices.");
  });

  it("skips leading blank lines rather than returning an empty purpose", () => {
    expect(agentPurpose("\n   \nChase overdue invoices.")).toBe("Chase overdue invoices.");
  });

  it("strips the markdown a person actually writes at the top of instructions", () => {
    expect(agentPurpose("# Billing bot\ndetails")).toBe("Billing bot");
    expect(agentPurpose("- Chase overdue invoices")).toBe("Chase overdue invoices");
    expect(agentPurpose("**Chase overdue invoices**")).toBe("Chase overdue invoices");
    expect(agentPurpose("> Chase overdue invoices")).toBe("Chase overdue invoices");
  });

  it("is null for instructions that are empty, blank or absent", () => {
    expect(agentPurpose("")).toBeNull();
    expect(agentPurpose("   \n  \n ")).toBeNull();
    expect(agentPurpose(null)).toBeNull();
    expect(agentPurpose(undefined)).toBeNull();
    // A line of pure markdown punctuation strips to nothing, and nothing is
    // a better answer than a stray "#".
    expect(agentPurpose("###")).toBeNull();
  });

  it("flattens whitespace, so a stored instruction cannot restructure the tool description it lands in", () => {
    const purpose = agentPurpose("Chase   overdue\tinvoices");
    expect(purpose).toBe("Chase overdue invoices");
    expect(purpose).not.toContain("\t");
  });

  it("caps a long first line and marks the cut", () => {
    const purpose = agentPurpose("word ".repeat(200));
    expect(purpose).not.toBeNull();
    expect(purpose!.length).toBeLessThanOrEqual(AGENT_PURPOSE_MAX_LENGTH + 3);
    expect(purpose!.endsWith("...")).toBe(true);
  });

  it("cuts a long line on a word boundary rather than mid-word", () => {
    const instructions =
      "alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike " +
      "november oscar papa quebec romeo sierra tango uniform victor whiskey";
    const purpose = agentPurpose(instructions);
    expect(purpose!.endsWith("...")).toBe(true);
    // The kept text is a real prefix of the instructions, and what follows it
    // there is a space - i.e. the cut fell between words, not inside one.
    const kept = purpose!.slice(0, -3);
    expect(instructions.startsWith(kept)).toBe(true);
    expect(instructions[kept.length]).toBe(" ");
  });

  it("does not hunt so far back for a space that the result becomes a fragment", () => {
    // One enormous token with a space only at the very front: cutting at that
    // space would return almost nothing, so the hard cut wins instead.
    const purpose = agentPurpose(`a ${"x".repeat(300)}`);
    expect(purpose!.length).toBeGreaterThan(AGENT_PURPOSE_MAX_LENGTH * 0.6);
  });

  it("leaves a line that is exactly at the cap untouched", () => {
    const exact = "y".repeat(AGENT_PURPOSE_MAX_LENGTH);
    expect(agentPurpose(exact)).toBe(exact);
  });
});

// End-user auth's agent_profile propagation (pivot doc §8, 14 Sep 2026):
// clone-on-create + resync-on-save. See the module header on
// cloneProfileForNewInstance/profileResyncPatch/mergeProfileResync for the
// full design; these tests are the spec for the field list agreement the
// whole mechanism depends on.

function ownerRow(overrides: Partial<AgentProfileRow> = {}): AgentProfileRow {
  return {
    id: 1,
    name: "support_bot",
    instructions: "You triage support tickets.",
    tools: JSON.stringify(["imap"]),
    enabled_vendors: JSON.stringify(["github"]),
    model_override: "llm:fast",
    updated_at: "2026-09-14T00:00:00.000Z",
    disabled_mcp_tools: JSON.stringify({ github: ["delete_repo"] }),
    recommended_connections: JSON.stringify([{ vendorId: "github", label: "GitHub", reason: "issues" }]),
    configured_at: "2026-09-01T00:00:00.000Z",
    profile_version: 7,
    ...overrides,
  };
}

describe("cloneProfileForNewInstance", () => {
  it("copies every resync field, including profile_version, verbatim from the owner", () => {
    const clone = cloneProfileForNewInstance(ownerRow(), "support_bot");
    expect(clone.instructions).toBe("You triage support tickets.");
    expect(clone.tools).toBe(JSON.stringify(["imap"]));
    expect(clone.enabled_vendors).toBe(JSON.stringify(["github"]));
    expect(clone.model_override).toBe("llm:fast");
    expect(clone.disabled_mcp_tools).toBe(JSON.stringify({ github: ["delete_repo"] }));
    expect(clone.configured_at).toBe("2026-09-01T00:00:00.000Z");
    expect(clone.profile_version).toBe(7);
  });

  it("overrides name to the instance's own definitionName, never the owner's", () => {
    const clone = cloneProfileForNewInstance(ownerRow({ name: "support_bot" }), "support_bot");
    expect(clone.name).toBe("support_bot");
  });

  it("stamps a fresh updated_at rather than copying the owner's", () => {
    const clone = cloneProfileForNewInstance(ownerRow({ updated_at: "2020-01-01T00:00:00.000Z" }), "x");
    expect(clone.updated_at).not.toBe("2020-01-01T00:00:00.000Z");
  });

  it("seeds an equally-unconfigured instance when the owner has no row yet", () => {
    const clone = cloneProfileForNewInstance(null, "brand_new");
    expect(clone.instructions).toBe("");
    expect(clone.configured_at).toBeNull();
    expect(clone.profile_version).toBe(1);
    expect(clone.name).toBe("brand_new");
  });
});

describe("profileResyncPatch", () => {
  it("carries exactly the resync fields, and only those", () => {
    const patch = profileResyncPatch(ownerRow());
    expect(patch).toEqual({
      instructions: "You triage support tickets.",
      tools: JSON.stringify(["imap"]),
      enabled_vendors: JSON.stringify(["github"]),
      model_override: "llm:fast",
      disabled_mcp_tools: JSON.stringify({ github: ["delete_repo"] }),
      configured_at: "2026-09-01T00:00:00.000Z",
      profile_version: 7,
    });
    // Never leaks recommended_connections or name - those stay
    // instance-local, never overwritten by a resync (mergeProfileResync
    // below carries them through from the receiving instance's own row).
    expect(patch).not.toHaveProperty("recommended_connections");
    expect(patch).not.toHaveProperty("name");
  });
});

describe("mergeProfileResync", () => {
  it("applies every patch field onto the current row", () => {
    const current = ownerRow({ name: "support_bot", profile_version: 3 });
    const patch = profileResyncPatch(ownerRow({ instructions: "New instructions", profile_version: 9 }));
    const merged = mergeProfileResync(current, patch, "support_bot");
    expect(merged.instructions).toBe("New instructions");
    expect(merged.profile_version).toBe(9);
  });

  it("keeps the receiving instance's own recommended_connections, never the patch's", () => {
    const current = ownerRow({ recommended_connections: JSON.stringify([{ vendorId: null, label: "Local note", reason: "r" }]) });
    const patch = profileResyncPatch(ownerRow());
    const merged = mergeProfileResync(current, patch, "support_bot");
    expect(merged.recommended_connections).toBe(
      JSON.stringify([{ vendorId: null, label: "Local note", reason: "r" }]),
    );
  });

  it("falls back to the same defaults as a brand-new instance when there is no current row", () => {
    const patch = profileResyncPatch(ownerRow());
    const merged = mergeProfileResync(null, patch, "support_bot");
    expect(merged.name).toBe("support_bot");
    expect(merged.recommended_connections).toBe("[]");
  });

  it("stamps a fresh updated_at", () => {
    const patch = profileResyncPatch(ownerRow());
    const merged = mergeProfileResync(ownerRow({ updated_at: "2020-01-01T00:00:00.000Z" }), patch, "x");
    expect(merged.updated_at).not.toBe("2020-01-01T00:00:00.000Z");
  });
});
