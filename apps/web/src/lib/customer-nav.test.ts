import { describe, expect, it } from "vitest";
import {
  CUSTOMER_AGENT_TABS,
  DEFAULT_CUSTOMER_TAB,
  agentListingHref,
  customerAgentFromPathname,
  customerAgentHref,
} from "./customer-nav";

describe("customerAgentHref", () => {
  it("defaults to chat, which is the only tab a customer came for", () => {
    expect(customerAgentHref("acme", "triage")).toBe("/dashboard/a/acme/triage/chat");
    expect(DEFAULT_CUSTOMER_TAB).toBe("chat");
    expect(CUSTOMER_AGENT_TABS[0]!.segment).toBe(DEFAULT_CUSTOMER_TAB);
  });

  it("encodes both segments", () => {
    expect(customerAgentHref("a b", "c d", "setup")).toBe("/dashboard/a/a%20b/c%20d/setup");
  });

  it("has no schedule tab, because that is a grant an operator may not have given", () => {
    expect(CUSTOMER_AGENT_TABS.map((t) => t.segment)).not.toContain("schedule");
  });
});

describe("agentListingHref", () => {
  it("is the short public address, which now belongs to the listing", () => {
    expect(agentListingHref("acme", "triage")).toBe("/acme/triage");
  });
});

describe("customerAgentFromPathname", () => {
  it("finds the pair on every tab", () => {
    for (const tab of CUSTOMER_AGENT_TABS) {
      expect(customerAgentFromPathname(`/dashboard/a/acme/triage/${tab.segment}`)).toEqual({
        team: "acme",
        agent: "triage",
        tab: tab.segment,
      });
    }
  });

  it("finds it on the bare path, which is what the redirect sees", () => {
    expect(customerAgentFromPathname("/dashboard/a/acme/triage")).toEqual({
      team: "acme",
      agent: "triage",
      tab: null,
    });
  });

  it("decodes the segments back to the real names", () => {
    expect(customerAgentFromPathname("/dashboard/a/a%20b/c%20d/chat")).toEqual({
      team: "a b",
      agent: "c d",
      tab: "chat",
    });
  });

  it("is null for every dashboard page that is not about one agent", () => {
    for (const path of [
      "/dashboard",
      "/dashboard/connections",
      "/dashboard/activity",
      "/dashboard/developer",
      "/dashboard/a",
      "/dashboard/a/acme",
      "/overview",
      "/",
    ]) {
      expect(customerAgentFromPathname(path)).toBeNull();
    }
  });

  it("does not throw on a malformed escape", () => {
    // `decodeURIComponent("%E0%A4%A")` throws. The sidebar must not.
    expect(() => customerAgentFromPathname("/dashboard/a/%E0%A4%A/x/chat")).not.toThrow();
    expect(customerAgentFromPathname("/dashboard/a/%E0%A4%A/x/chat")).toBeNull();
  });
});
