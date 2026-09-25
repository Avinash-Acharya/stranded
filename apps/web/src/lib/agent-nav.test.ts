import { describe, expect, it } from "vitest";
import {
  AGENT_TABS,
  DEFAULT_AGENT_TAB,
  agentChatHref,
  agentFromPathname,
  agentTabHref,
  resolveActiveAgent,
} from "./agent-nav";

describe("agentTabHref", () => {
  it("defaults to the first tab, which is what the agent picker navigates to", () => {
    expect(agentTabHref("triage")).toBe("/agents/triage/settings");
    expect(DEFAULT_AGENT_TAB).toBe(AGENT_TABS[0]!.segment);
  });

  it("encodes a name that needs it", () => {
    // Agent names are slugs (agent-naming.ts), so this is belt-and-braces -
    // but a legacy name with an underscore, or anything a future rename
    // allows, must not be able to break out of its path segment.
    expect(agentTabHref("a b", "schedule")).toBe("/agents/a%20b/schedule");
  });
});

describe("agentChatHref", () => {
  it("passes the agent as a query parameter, not a path segment", () => {
    expect(agentChatHref("triage")).toBe("/chat?agent=triage");
  });
});

describe("agentFromPathname", () => {
  it("finds the agent on every tab", () => {
    for (const tab of AGENT_TABS) {
      expect(agentFromPathname(`/agents/triage/${tab.segment}`)).toBe("triage");
    }
  });

  it("finds it on a bare agent path, which is what the redirect sees", () => {
    expect(agentFromPathname("/agents/triage")).toBe("triage");
  });

  it("decodes the segment back to the real name", () => {
    expect(agentFromPathname("/agents/a%20b/settings")).toBe("a b");
  });

  it("is null for every page that is not about one agent", () => {
    for (const path of ["/activity", "/org", "/connections", "/chat", "/approvals", "/"]) {
      expect(agentFromPathname(path)).toBeNull();
    }
  });

  it("is null for /agents itself, which no longer exists as a page", () => {
    expect(agentFromPathname("/agents")).toBeNull();
    expect(agentFromPathname("/agents/new")).toBeNull();
    expect(agentFromPathname("/agents/new/settings")).toBe("new");
    expect(agentFromPathname("/agents/")).toBeNull();
  });

  it("does not throw on a malformed escape", () => {
    // `decodeURIComponent("%E0%A4%A")` throws. The sidebar must not.
    expect(() => agentFromPathname("/agents/%E0%A4%A/settings")).not.toThrow();
  });
});

describe("resolveActiveAgent", () => {
  const team = ["triage", "billing"];

  it("takes the agent in the path, always", () => {
    // Even over a remembered one, and even when the team list has not
    // arrived: the path is the page being rendered, and a sidebar that
    // disagrees with it is worse than one that is briefly behind.
    expect(
      resolveActiveAgent({
        pathAgent: "billing",
        remembered: "triage",
        liveAgentNames: team,
        primaryAgent: "triage",
      }),
    ).toBe("billing");
    expect(
      resolveActiveAgent({
        pathAgent: "billing",
        remembered: null,
        liveAgentNames: null,
        primaryAgent: null,
      }),
    ).toBe("billing");
  });

  it("keeps the selection on a page whose path names no agent", () => {
    // THE BUG THIS EXISTS FOR: Overview, Activity, Chat, Keys and Org
    // settings each emptied the picker and took the whole agent group out of
    // the sidebar, so glancing at the org's activity cost you your place.
    expect(
      resolveActiveAgent({
        pathAgent: null,
        remembered: "billing",
        liveAgentNames: team,
        primaryAgent: "triage",
      }),
    ).toBe("billing");
  });

  it("trusts what is remembered while the team's agents are still loading", () => {
    expect(
      resolveActiveAgent({
        pathAgent: null,
        remembered: "billing",
        liveAgentNames: null,
        primaryAgent: null,
      }),
    ).toBe("billing");
  });

  it("drops a remembered agent that is not this team's", () => {
    // Deleted, or belonging to another org on a shared browser. The stored
    // name is a hint, never a fact.
    expect(
      resolveActiveAgent({
        pathAgent: null,
        remembered: "someone-elses-bot",
        liveAgentNames: team,
        primaryAgent: "triage",
      }),
    ).toBe("triage");
  });

  it("falls back to the primary agent when nothing is remembered", () => {
    expect(
      resolveActiveAgent({
        pathAgent: null,
        remembered: null,
        liveAgentNames: team,
        primaryAgent: "triage",
      }),
    ).toBe("triage");
  });

  it("is null for a team with no agents, and while nothing is known", () => {
    expect(
      resolveActiveAgent({
        pathAgent: null,
        remembered: null,
        liveAgentNames: [],
        primaryAgent: null,
      }),
    ).toBeNull();
    expect(
      resolveActiveAgent({
        pathAgent: null,
        remembered: null,
        liveAgentNames: null,
        primaryAgent: null,
      }),
    ).toBeNull();
  });
});
