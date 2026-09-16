import { describe, expect, it } from "vitest";
import {
  agentNamesForFanout,
  describeAgentRoster,
  endUserMcpAgentNames,
  primaryAgentName,
} from "./agent-fanout";
import { PRIMARY_AGENT_NAME } from "./agent-destroy";

describe("primaryAgentName", () => {
  it("returns the agent the registry flags, whatever it is called", () => {
    // The whole point: a builder names their own primary agent now, so the
    // answer is a row lookup and not the string `agent_default`.
    expect(
      primaryAgentName([
        { name: "triage", status: "active", is_primary: 1 },
        { name: "billing", status: "active", is_primary: 0 },
      ]),
    ).toBe("triage");
  });

  it("still resolves a legacy team whose primary really is agent_default", () => {
    expect(
      primaryAgentName([{ name: PRIMARY_AGENT_NAME, status: "active", is_primary: 1 }]),
    ).toBe(PRIMARY_AGENT_NAME);
  });

  it("is null for a team with no agents at all", () => {
    // Never a made-up name: every caller hands this to getAgentByName, which
    // CREATES the Durable Object it is given.
    expect(primaryAgentName([])).toBeNull();
  });

  it("never names an agent that is mid-teardown", () => {
    expect(
      primaryAgentName([{ name: "triage", status: "destroying", is_primary: 1 }]),
    ).toBeNull();
  });

  it("falls back to a live agent when the flagged primary is being destroyed", () => {
    // A team mid-teardown of its primary still has agents, and every
    // name-optional route would otherwise 404 until that finished.
    expect(
      primaryAgentName([
        { name: "triage", status: "destroying", is_primary: 1 },
        { name: "billing", status: "active", is_primary: 0 },
      ]),
    ).toBe("billing");
  });

  it("falls back to the first live agent when nothing carries the flag", () => {
    expect(
      primaryAgentName([
        { name: "billing", status: "active", is_primary: 0 },
        { name: "triage", status: "active", is_primary: 0 },
      ]),
    ).toBe("billing");
  });
});

describe("agentNamesForFanout", () => {
  it("returns nothing for a team with no registered agents - no agent is force-included", () => {
    expect(agentNamesForFanout([])).toEqual([]);
  });

  it("includes every active registered agent, primary or not", () => {
    const names = agentNamesForFanout([
      { name: PRIMARY_AGENT_NAME, status: "active" },
      { name: "agent_billing-bot", status: "active" },
      { name: "agent_support-bot", status: "active" },
    ]);
    expect(new Set(names)).toEqual(
      new Set([PRIMARY_AGENT_NAME, "agent_billing-bot", "agent_support-bot"]),
    );
  });

  it("excludes a non-primary agent that is mid-teardown", () => {
    const names = agentNamesForFanout([
      { name: "agent_billing-bot", status: "destroying" },
      { name: "agent_support-bot", status: "active" },
    ]);
    expect(names).not.toContain("agent_billing-bot");
    expect(names).toContain("agent_support-bot");
  });

  it("excludes the primary itself when the registry says it's mid-teardown", () => {
    // Addressing a Durable Object stub that no longer exists recreates it -
    // never RPC a destroying agent for anything other than the destroy
    // sequence itself, primary or not.
    const names = agentNamesForFanout([{ name: PRIMARY_AGENT_NAME, status: "destroying" }]);
    expect(names).not.toContain(PRIMARY_AGENT_NAME);
    expect(names).toEqual([]);
  });
});

// Mirrors GET /api/team/approvals' own control flow byte-for-byte (server.ts):
// agentNamesForFanout(registry) -> RPC each agent DO -> tag every row with
// agent_name -> flatten. This repo has no @cloudflare/vitest-pool-workers (see
// team-agents.ts's header comment), so the route itself can't be invoked from
// a test - this proves the merge/tag logic against fake DO stubs instead of
// only the name-selection half above.
async function simulateApprovalsFanout(
  registry: { name: string; status: "active" | "archived" | "destroying" }[],
  pendingByAgent: Record<string, { workflow_id: string }[]>,
): Promise<{ workflow_id: string; agent_name: string }[]> {
  const names = agentNamesForFanout(registry);
  const results = await Promise.all(
    names.map(async (name) => {
      const pending = pendingByAgent[name] ?? [];
      return pending.map((row) => ({ ...row, agent_name: name }));
    }),
  );
  return results.flat();
}

describe("approvals fan-out simulation (GET /api/team/approvals' route logic)", () => {
  it("surfaces a non-primary agent's pending approval tagged with its own agent_name, not just the primary's", async () => {
    const registry = [{ name: "agent_billing-bot", status: "active" as const }];
    const approvals = await simulateApprovalsFanout(registry, {
      "agent_billing-bot": [{ workflow_id: "wf_1" }],
    });
    expect(approvals).toEqual([{ workflow_id: "wf_1", agent_name: "agent_billing-bot" }]);
  });

  it("merges pending approvals from both the primary and a second agent", async () => {
    const registry = [
      { name: PRIMARY_AGENT_NAME, status: "active" as const },
      { name: "agent_billing-bot", status: "active" as const },
    ];
    const approvals = await simulateApprovalsFanout(registry, {
      [PRIMARY_AGENT_NAME]: [{ workflow_id: "wf_primary" }],
      "agent_billing-bot": [{ workflow_id: "wf_billing" }],
    });
    expect(approvals.sort((a, b) => a.workflow_id.localeCompare(b.workflow_id))).toEqual([
      { workflow_id: "wf_billing", agent_name: "agent_billing-bot" },
      { workflow_id: "wf_primary", agent_name: PRIMARY_AGENT_NAME },
    ]);
  });

  it("returns an empty array when no agent has a pending approval", async () => {
    const registry = [{ name: "agent_billing-bot", status: "active" as const }];
    const approvals = await simulateApprovalsFanout(registry, {});
    expect(approvals).toEqual([]);
  });

  it("returns an empty array for a team with no registered agents at all", async () => {
    const approvals = await simulateApprovalsFanout([], {});
    expect(approvals).toEqual([]);
  });
});

describe("describeAgentRoster", () => {
  const row = (
    name: string,
    display_name: string,
    is_primary = 0,
    status: "active" | "archived" | "destroying" = "active",
    purpose: string | null = null,
  ) => ({ name, display_name, is_primary, status, purpose });

  it("names the default so a caller knows what omitting agentName does", () => {
    expect(describeAgentRoster([row(PRIMARY_AGENT_NAME, "Assistant", 1)])).toBe(
      `${PRIMARY_AGENT_NAME} (Assistant) [default]`,
    );
  });

  it("gives both spellings - the parameter takes `name`, the human recognises the display name", () => {
    expect(describeAgentRoster([row("agent_billing-bot", "Billing bot")])).toBe(
      "agent_billing-bot (Billing bot)",
    );
  });

  it("does not repeat itself when the display name is already the name", () => {
    expect(describeAgentRoster([row("agent_billing-bot", "agent_billing-bot")])).toBe(
      "agent_billing-bot",
    );
  });

  it("lists a five-agent team - the case where guessing the default was the whole problem", () => {
    const roster = describeAgentRoster([
      row(PRIMARY_AGENT_NAME, "Assistant", 1),
      row("agent_billing-bot", "Billing bot"),
      row("agent_support-bot", "Support bot"),
      row("agent_ops-bot", "Ops bot"),
      row("agent_research-bot", "Research bot"),
    ]);
    expect(roster).toBe(
      `${PRIMARY_AGENT_NAME} (Assistant) [default], agent_billing-bot (Billing bot), ` +
        "agent_support-bot (Support bot), agent_ops-bot (Ops bot), agent_research-bot (Research bot)",
    );
  });

  it("never advertises a name the handlers' own guard would reject", () => {
    // The description and the validation both come off agentNamesForFanout,
    // so a destroying agent cannot appear in one and be refused by the other.
    const registry = [
      row(PRIMARY_AGENT_NAME, "Assistant", 1),
      row("agent_billing-bot", "Billing bot", 0, "destroying"),
    ];
    const roster = describeAgentRoster(registry);
    expect(roster).not.toContain("agent_billing-bot");
    for (const name of agentNamesForFanout(registry)) {
      expect(roster).toContain(name);
    }
  });

  it("is empty rather than a stray separator when the registry read comes back empty", () => {
    expect(describeAgentRoster([])).toBe("");
  });
});

describe("describeAgentRoster - the purpose column", () => {
  const row = (name: string, display_name: string, purpose: string | null) => ({
    name,
    display_name,
    is_primary: 0,
    status: "active" as const,
    purpose,
  });

  it("says what each agent is for, which is the whole point of the column", () => {
    expect(
      describeAgentRoster([row("agent_billing-bot", "Billing bot", "Chases overdue invoices")]),
    ).toBe("agent_billing-bot (Billing bot) - Chases overdue invoices");
  });

  it("separates two agents a name alone could not tell apart", () => {
    // The reported case: "Bot 1" and "Bot 2" are a coin flip, and run_agent's
    // guard only checks a name EXISTS - a valid-but-wrong one sails through.
    const roster = describeAgentRoster([
      row("agent_bot-1", "Bot 1", "Triages inbound support email"),
      row("agent_bot-2", "Bot 2", "Posts the daily revenue summary to Slack"),
    ]);
    expect(roster).toContain("Bot 1) - Triages inbound support email");
    expect(roster).toContain("Bot 2) - Posts the daily revenue summary to Slack");
  });

  it("degrades to the previous behaviour for an agent whose config predates the column", () => {
    expect(describeAgentRoster([row("agent_billing-bot", "Billing bot", null)])).toBe(
      "agent_billing-bot (Billing bot)",
    );
  });

  it("mixes agents with and without a purpose without a stray separator", () => {
    const roster = describeAgentRoster([
      row("agent_bot-1", "Bot 1", null),
      row("agent_bot-2", "Bot 2", "Posts the daily revenue summary"),
    ]);
    expect(roster).toBe(
      "agent_bot-1 (Bot 1), agent_bot-2 (Bot 2) - Posts the daily revenue summary",
    );
  });
});

describe("endUserMcpAgentNames", () => {
  const row = (name: string, end_user_mcp: number, status: "active" | "destroying" = "active") => ({
    name,
    status,
    end_user_mcp,
  });

  it("is empty until a builder grants it, which is the whole point", () => {
    // Off by default: a customer's editor can spend the builder's model key
    // through `ask_agent`, so nothing is reachable until a human says so.
    expect(endUserMcpAgentNames([row("triage", 0), row("billing", 0)])).toEqual([]);
  });

  it("returns only the granted agents", () => {
    expect(endUserMcpAgentNames([row("triage", 1), row("billing", 0)])).toEqual(["triage"]);
  });

  it("never returns an agent that is being torn down, granted or not", () => {
    // A grant cannot re-admit a name `agentNamesForFanout` excludes -
    // addressing a destroying DO resurrects it.
    expect(endUserMcpAgentNames([row("triage", 1, "destroying"), row("billing", 1)])).toEqual([
      "billing",
    ]);
  });

  it("keeps registry order, so the roster a model reads is stable", () => {
    expect(endUserMcpAgentNames([row("a", 1), row("b", 1), row("c", 1)])).toEqual(["a", "b", "c"]);
  });
});
