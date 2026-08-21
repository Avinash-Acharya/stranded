import { describe, expect, it } from "vitest";
import { agentNamesForFanout, agentsWithPrimaryFallback } from "./agent-fanout";
import { PRIMARY_AGENT_NAME } from "./agent-destroy";

describe("agentNamesForFanout", () => {
  it("force-includes the primary agent when the registry has no row for it", () => {
    // Every team pre-Task-8 - see the module's header comment.
    expect(agentNamesForFanout([])).toEqual([PRIMARY_AGENT_NAME]);
  });

  it("includes every active registered agent alongside the primary", () => {
    const names = agentNamesForFanout([
      { name: "agent_billing-bot", status: "active" },
      { name: "agent_support-bot", status: "active" },
    ]);
    expect(new Set(names)).toEqual(
      new Set([PRIMARY_AGENT_NAME, "agent_billing-bot", "agent_support-bot"]),
    );
  });

  it("does not duplicate the primary when it is already registered and active", () => {
    const names = agentNamesForFanout([
      { name: PRIMARY_AGENT_NAME, status: "active" },
      { name: "agent_billing-bot", status: "active" },
    ]);
    expect(names.filter((n) => n === PRIMARY_AGENT_NAME)).toHaveLength(1);
    expect(new Set(names)).toEqual(new Set([PRIMARY_AGENT_NAME, "agent_billing-bot"]));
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
    // The one case the force-include must not override - RPCing it would
    // resurrect a DO that offboarding is actively tearing down.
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

// Final whole-branch review finding 1: GET /api/team/agents and
// planAgentCreation both need full-row (or at least name+status) display
// data with the primary force-included, not just the bare names
// agentNamesForFanout returns.
describe("agentsWithPrimaryFallback", () => {
  it("synthesizes a stand-in primary row when the registry has no row for it", () => {
    const synth = { name: PRIMARY_AGENT_NAME, status: "active" as const };
    const result = agentsWithPrimaryFallback([], () => synth);
    expect(result).toEqual([synth]);
  });

  it("leaves the registry untouched when the primary is already registered active", () => {
    const rows = [
      { name: PRIMARY_AGENT_NAME, status: "active" as const },
      { name: "agent_billing-bot", status: "active" as const },
    ];
    const result = agentsWithPrimaryFallback(rows, () => {
      throw new Error("should not be called - a real primary row already exists");
    });
    expect(result).toEqual(rows);
  });

  it("returns a real 'destroying' primary row unchanged - does not exclude it like agentNamesForFanout does", () => {
    // Unlike agentNamesForFanout (which must never RPC a destroying DO),
    // display/count callers want to see the real status, not have it
    // silently dropped.
    const rows = [{ name: PRIMARY_AGENT_NAME, status: "destroying" as const }];
    const result = agentsWithPrimaryFallback(rows, () => {
      throw new Error("should not be called - a row already exists, even if destroying");
    });
    expect(result).toEqual(rows);
  });

  it("prepends the synthesized primary ahead of real non-primary agents", () => {
    const rows = [{ name: "agent_billing-bot", status: "active" as const }];
    const synth = { name: PRIMARY_AGENT_NAME, status: "active" as const };
    const result = agentsWithPrimaryFallback(rows, () => synth);
    expect(result).toEqual([synth, ...rows]);
  });
});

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
});
