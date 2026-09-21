import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { primaryAgentName } from "./agent-fanout";

// THE BUILDER'S INBOUND MCP SERVER, CHECKED THE ONLY WAY IT CAN BE.
//
// `createStrandedMcpServer` takes a live Team DO stub and an ExecutionContext,
// neither of which this repo's vitest setup can produce (no
// @cloudflare/vitest-pool-workers - see agent-fanout.ts's own note). So the two
// things that went wrong here on 21 Sep 2026 are checked as a source scan, the
// same idiom web-links.test.ts uses for the same reason: the values are
// assembled inside a closure at request time, which is precisely why nothing
// was checking them.
//
// Both were invisible failures rather than crashes, which is what makes them
// worth a standing test:
//
//   1. `recall` searched the TEAM'S SHARED MEMORY - the pre-pivot product.
//      `/memory` came off the sidebar when the app was rebuilt around one
//      agent at a time, so the endpoint was advertising a tool for a feature
//      the product no longer has.
//   2. An omitted `agentName` fell back to the literal `agent_default`, which
//      the registry check immediately below it then rejected on every team
//      whose builder named their own primary - i.e. every team created since
//      15 Sep 2026.

// Read rather than imported: `mcp-server.ts` pulls in `agents`, which resolves
// `cloudflare:workers`, and this repo's vitest has no Workers pool to serve it.
const SOURCE = readFileSync(path.join(__dirname, "mcp-server.ts"), "utf8");

/** `STRANDED_MCP_TOOL_NAMES`, read out of the literal it is declared as. */
const ADVERTISED = (() => {
  const block = SOURCE.match(/STRANDED_MCP_TOOL_NAMES = \[([^\]]*)\]/);
  if (!block) throw new Error("STRANDED_MCP_TOOL_NAMES is no longer a plain array literal");
  return [...block[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
})();

describe("the builder's inbound MCP tool set", () => {
  it("offers the agent's knowledge base, not team memory", () => {
    expect(ADVERTISED).toContain("search_knowledge");
    expect(ADVERTISED).not.toContain("recall");
  });

  it("advertises exactly the tools it registers", () => {
    const registered = [...SOURCE.matchAll(/server\.registerTool\(\s*"([a-z_]+)"/g)].map(
      (m) => m[1],
    );
    expect(registered.sort()).toEqual([...ADVERTISED].sort());
  });

  it("names the same tool the agent itself uses for the same store", () => {
    const agentTool = readFileSync(path.join(__dirname, "tools", "search-knowledge.ts"), "utf8");
    expect(agentTool).toContain("search_knowledge: tool(");
    expect(SOURCE).toContain('"search_knowledge"');
  });

  it("reads the team's knowledge index, not the shared-memory RPCs", () => {
    expect(SOURCE).toContain("searchAgentKnowledge");
    expect(SOURCE).not.toContain("getKnowledgeSummary");
    // `searchKnowledge` is TeamDO's shared-memory read. `searchAgentKnowledge`
    // contains it as a substring, so match the call rather than the name.
    expect(SOURCE).not.toMatch(/team\.searchKnowledge\(/);
  });
});

describe("what an omitted agentName means", () => {
  it("never falls back to the literal agent_default", () => {
    expect(SOURCE).not.toContain("agent_default\"");
    expect(SOURCE).toContain("primaryAgentName(agents)");
  });

  it("resolves the primary from the registry flag, not the first row", () => {
    const rows = [
      { name: "inbox", status: "active", is_primary: 0 },
      { name: "triage", status: "active", is_primary: 1 },
    ] as const;
    expect(primaryAgentName(rows)).toBe("triage");
  });

  it("has no primary to fall back to on a team with nothing addressable", () => {
    expect(primaryAgentName([])).toBeNull();
    expect(
      primaryAgentName([{ name: "triage", status: "destroying", is_primary: 1 }]),
    ).toBeNull();
  });
});
