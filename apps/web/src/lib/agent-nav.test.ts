import { describe, expect, it } from "vitest";
import {
  AGENT_TABS,
  DEFAULT_AGENT_TAB,
  agentChatHref,
  agentFromPathname,
  agentTabHref,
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
    expect(agentFromPathname("/agents/")).toBeNull();
  });

  it("does not throw on a malformed escape", () => {
    // `decodeURIComponent("%E0%A4%A")` throws. The sidebar must not.
    expect(() => agentFromPathname("/agents/%E0%A4%A/settings")).not.toThrow();
  });
});
