import { describe, expect, it } from "vitest";
import {
  CUSTOMER_AGENT_TABS,
  DEFAULT_CUSTOMER_TAB,
  agentListingHref,
  customerAgentFromPathname,
  customerAgentHref,
  customerAgentTabs,
} from "./customer-nav";

/** Every segment a customer's dashboard can route to, whatever was granted. */
const EVERY_SEGMENT = customerAgentTabs({ schedules: true, metered: true }).map(
  (tab) => tab.segment,
);

describe("customerAgentHref", () => {
  it("defaults to chat, which is the only tab a customer came for", () => {
    expect(customerAgentHref("acme", "triage")).toBe("/dashboard/a/acme/triage/chat");
    expect(DEFAULT_CUSTOMER_TAB).toBe("chat");
    expect(CUSTOMER_AGENT_TABS[0]!.segment).toBe(DEFAULT_CUSTOMER_TAB);
  });

  it("encodes both segments", () => {
    expect(customerAgentHref("a b", "c d", "setup")).toBe("/dashboard/a/a%20b/c%20d/setup");
  });

  it("still opens on chat even when every optional tab exists", () => {
    // A grant must never change where somebody lands. Chat is the only row
    // here anybody came for, and an operator switching on schedules must not
    // move the front door.
    expect(customerAgentTabs({ schedules: true, metered: true })[0]!.segment).toBe("chat");
  });
});

describe("which rows a customer gets", () => {
  // The rule these tests hold in place: a row exists when the thing behind it
  // exists, and is absent when it does not. Never a greyed-out row leading to
  // "your operator does not offer this" - that is an upsell aimed at somebody
  // who cannot act on it, and it is what the schedules section refused to
  // draw long before there was a tab.
  it("draws neither optional row when the operator granted nothing", () => {
    const segments = customerAgentTabs({ schedules: false, metered: false }).map(
      (t) => t.segment,
    );
    expect(segments).toEqual(["chat", "setup", "activity", "about"]);
  });

  it("draws Schedule only when the operator granted customer schedules", () => {
    expect(customerAgentTabs({ schedules: true, metered: false }).map((t) => t.segment)).toContain(
      "schedule",
    );
    expect(
      customerAgentTabs({ schedules: false, metered: false }).map((t) => t.segment),
    ).not.toContain("schedule");
  });

  it("draws Billing only on an agent that charges", () => {
    // An agent with no declared tier has no balance, nothing to buy and
    // nothing to renew. A Billing row on it is a bill nobody is sending.
    expect(customerAgentTabs({ schedules: false, metered: true }).map((t) => t.segment)).toContain(
      "billing",
    );
    expect(
      customerAgentTabs({ schedules: false, metered: false }).map((t) => t.segment),
    ).not.toContain("billing");
  });

  it("keeps the same order however many rows there are", () => {
    // The optional rows slot in rather than append, so turning one on does
    // not reshuffle the four a customer already knew the position of.
    expect(customerAgentTabs({ schedules: true, metered: true }).map((t) => t.segment)).toEqual([
      "chat",
      "setup",
      "schedule",
      "activity",
      "billing",
      "about",
    ]);
  });

  it("exports the ungranted set as the default, for the first paint", () => {
    // The shell draws this while the roster read is still in flight. It has
    // to be the conservative set: a row that appears a moment late is a
    // sidebar settling, a row that appears and then vanishes is a feature
    // being taken away in front of somebody.
    expect(CUSTOMER_AGENT_TABS.map((t) => t.segment)).toEqual(
      customerAgentTabs({ schedules: false, metered: false }).map((t) => t.segment),
    );
  });
});

describe("agentListingHref", () => {
  it("is the short public address, which now belongs to the listing", () => {
    expect(agentListingHref("acme", "triage")).toBe("/acme/triage");
  });
});

describe("customerAgentFromPathname", () => {
  it("finds the pair on every tab", () => {
    for (const segment of EVERY_SEGMENT) {
      expect(customerAgentFromPathname(`/dashboard/a/acme/triage/${segment}`)).toEqual({
        team: "acme",
        agent: "triage",
        tab: segment,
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
