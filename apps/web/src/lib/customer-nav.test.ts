import { describe, expect, it } from "vitest";
import {
  CUSTOMER_AGENT_TABS,
  CUSTOMER_ALL_AGENTS,
  CUSTOMER_EVERYTHING_LINKS,
  CUSTOMER_FOOTER_ITEMS,
  DEFAULT_CUSTOMER_TAB,
  agentListingHref,
  customerAgentFromPathname,
  customerAgentHref,
  customerAgentTabs,
  resolveActiveCustomerAgent,
} from "./customer-nav";

/** Every segment a customer's dashboard can route to, whatever was granted. */
const EVERY_SEGMENT = customerAgentTabs({ schedules: true, install: false,
      webhooks: false, metered: true, editor: true }).map(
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
    expect(customerAgentTabs({ schedules: true, install: false,
      webhooks: false, metered: true, editor: true })[0]!.segment).toBe("chat");
  });
});

describe("which rows a customer gets", () => {
  // The rule these tests hold in place: a row exists when the thing behind it
  // exists, and is absent when it does not. Never a greyed-out row leading to
  // "your operator does not offer this" - that is an upsell aimed at somebody
  // who cannot act on it, and it is what the schedules section refused to
  // draw long before there was a tab.
  it("draws neither optional row when the operator granted nothing", () => {
    const segments = customerAgentTabs({ schedules: false, install: false,
      webhooks: false, metered: false, editor: false }).map(
      (t) => t.segment,
    );
    expect(segments).toEqual(["chat", "setup", "activity", "files", "about"]);
  });

  it("draws Triggers when the operator granted customer schedules", () => {
    expect(customerAgentTabs({ schedules: true, install: false,
      webhooks: false, metered: false, editor: false }).map((t) => t.segment)).toContain(
      "schedule",
    );
    expect(
      customerAgentTabs({ schedules: false, install: false,
      webhooks: false, metered: false, editor: false }).map((t) => t.segment),
    ).not.toContain("schedule");
  });

  it("draws Triggers on the Slack install alone, with no schedules grant", () => {
    // The two halves of that tab are independent grants, and an operator who
    // offers only a Slack install must still get the row - otherwise the
    // install has no address, which is the bug that had it living at the
    // foot of Connections.
    const tabs = customerAgentTabs({
      schedules: false,
      install: true,
      webhooks: false,
      metered: false,
      editor: false,
    });
    expect(tabs.map((t) => t.segment)).toContain("schedule");
    expect(tabs.find((t) => t.segment === "schedule")!.label).toBe("Triggers");
  });

  it("draws Billing only on an agent that charges", () => {
    // An agent with no declared tier has no balance, nothing to buy and
    // nothing to renew. A Billing row on it is a bill nobody is sending.
    expect(customerAgentTabs({ schedules: false, install: false,
      webhooks: false, metered: true, editor: false }).map((t) => t.segment)).toContain(
      "billing",
    );
    expect(
      customerAgentTabs({ schedules: false, install: false,
      webhooks: false, metered: false, editor: false }).map((t) => t.segment),
    ).not.toContain("billing");
  });

  it("draws Developer only on an agent the operator offers over MCP", () => {
    // Per agent, not per operator: a builder can offer one of five agents
    // from the editor, and a Developer tab on the other four leads to a
    // command whose server cannot reach the agent whose page it was on.
    expect(
      customerAgentTabs({ schedules: false, install: false,
      webhooks: false, metered: false, editor: true }).map((t) => t.segment),
    ).toContain("developer");
    expect(
      customerAgentTabs({ schedules: false, install: false,
      webhooks: false, metered: false, editor: false }).map((t) => t.segment),
    ).not.toContain("developer");
  });

  it("calls the accounts tab Connections while still routing it at setup", () => {
    // The label moved and the URL did not (18 Sep 2026): the segment is in
    // every link already handed out, and a URL is a promise in a way a label
    // is not.
    const tab = CUSTOMER_AGENT_TABS.find((t) => t.segment === "setup");
    expect(tab?.label).toBe("Connections");
  });

  it("keeps the same order however many rows there are", () => {
    // The optional rows slot in rather than append, so turning one on does
    // not reshuffle the four a customer already knew the position of.
    expect(
      customerAgentTabs({ schedules: true, install: false,
      webhooks: false, metered: true, editor: true }).map((t) => t.segment),
    ).toEqual(["chat", "setup", "schedule", "activity", "files", "billing", "developer", "about"]);
  });

  it("exports the ungranted set as the default, for the first paint", () => {
    // The shell draws this while the roster read is still in flight. It has
    // to be the conservative set: a row that appears a moment late is a
    // sidebar settling, a row that appears and then vanishes is a feature
    // being taken away in front of somebody.
    expect(CUSTOMER_AGENT_TABS.map((t) => t.segment)).toEqual(
      customerAgentTabs({ schedules: false, install: false,
      webhooks: false, metered: false, editor: false }).map((t) => t.segment),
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

describe("what is left outside the agent's own tabs", () => {
  // THE SECOND PASS AT THIS (18 Sep 2026). The first put "All agents", "All
  // connections", "All activity", "Developer" and "Account" in a group below
  // the tabs, disambiguated by the word "All" - and it was still reported as
  // redundant, correctly. A word fixes an AMBIGUITY. It does not fix a
  // DUPLICATION, and each of those rows was the agent row above it with a
  // wider WHERE clause.
  it("leaves exactly one cross-agent row in the sidebar", () => {
    expect(CUSTOMER_ALL_AGENTS.href).toBe("/dashboard");
    expect(CUSTOMER_FOOTER_ITEMS).toHaveLength(1);
    expect(CUSTOMER_FOOTER_ITEMS[0]!.href).toBe("/dashboard/account");
  });

  it("never reuses a label the agent tabs already use", () => {
    // Two rows reading "Connections", one meaning this agent and one meaning
    // all of them, is the ambiguity that made the builder's old team-wide
    // "Connections" silently address the primary agent and nothing else.
    const tabLabels = new Set(
      customerAgentTabs({ schedules: true, install: false,
      webhooks: false, metered: true, editor: true }).map((t) =>
        t.label.toLowerCase(),
      ),
    );
    for (const item of [CUSTOMER_ALL_AGENTS, ...CUSTOMER_FOOTER_ITEMS]) {
      expect(tabLabels.has(item.label.toLowerCase())).toBe(false);
    }
  });

  it("keeps every row and link inside the customer dashboard", () => {
    // One that pointed at a builder route would hand a customer a page that
    // redirects them into an org they do not have.
    for (const item of [CUSTOMER_ALL_AGENTS, ...CUSTOMER_FOOTER_ITEMS, ...CUSTOMER_EVERYTHING_LINKS]) {
      expect(item.href.startsWith("/dashboard")).toBe(true);
    }
  });

  it("moves the cross-agent pages off the sidebar without deleting them", () => {
    // `/dashboard/connections` in particular cannot go anywhere: it is where
    // the agent Worker's OAuth callback lands, because the Durable Object
    // that configures that redirect does not know the team slug.
    const hrefs = CUSTOMER_EVERYTHING_LINKS.map((l) => l.href);
    expect(hrefs).toContain("/dashboard/connections");
    expect(hrefs).toContain("/dashboard/activity");
    expect(hrefs).toContain("/dashboard/developer");
  });

  it("gives every cross-agent link a sentence saying what it spans", () => {
    // It is a card on `/dashboard`, not a nav row, and a card with only a
    // label is a nav row that takes more space.
    for (const link of CUSTOMER_EVERYTHING_LINKS) {
      expect(link.blurb.length).toBeGreaterThan(20);
    }
  });
});

describe("resolveActiveCustomerAgent", () => {
  const acme = { team: "acme", agent: "triage" };
  const globex = { team: "globex", agent: "triage" };
  const live = [acme, globex];

  it("lets the path win over anything remembered", () => {
    expect(
      resolveActiveCustomerAgent({
        pathAgent: globex,
        remembered: acme,
        live,
        fallback: acme,
      }),
    ).toEqual(globex);
  });

  it("keeps a remembered selection on a page that is not about an agent", () => {
    expect(
      resolveActiveCustomerAgent({ pathAgent: null, remembered: globex, live, fallback: acme }),
    ).toEqual(globex);
  });

  it("distinguishes two agents of the same name from different operators", () => {
    // The whole reason a customer's remembered value carries the operator
    // and the builder's does not: `triage` is not a unique key here.
    expect(
      resolveActiveCustomerAgent({
        pathAgent: null,
        remembered: { team: "globex", agent: "triage" },
        live: [acme],
        fallback: acme,
      }),
    ).toEqual(acme);
  });

  it("drops a remembered agent the roster no longer has", () => {
    expect(
      resolveActiveCustomerAgent({
        pathAgent: null,
        remembered: { team: "acme", agent: "gone" },
        live,
        fallback: globex,
      }),
    ).toEqual(globex);
  });

  it("trusts the hint provisionally while the roster is still loading", () => {
    // The alternative is a sidebar that rebuilds itself half a second after
    // every navigation.
    expect(
      resolveActiveCustomerAgent({
        pathAgent: null,
        remembered: acme,
        live: null,
        fallback: null,
      }),
    ).toEqual(acme);
  });

  it("commits to nothing while the roster is loading and nothing is remembered", () => {
    expect(
      resolveActiveCustomerAgent({
        pathAgent: null,
        remembered: null,
        live: null,
        fallback: acme,
      }),
    ).toBeNull();
  });

  it("falls back to the most recently used agent", () => {
    expect(
      resolveActiveCustomerAgent({ pathAgent: null, remembered: null, live, fallback: globex }),
    ).toEqual(globex);
  });

  it("returns null for somebody with no agents at all", () => {
    // A real answer, not a failure: the account rows alone are the correct
    // sidebar for a dashboard with nothing in it.
    expect(
      resolveActiveCustomerAgent({ pathAgent: null, remembered: null, live: [], fallback: null }),
    ).toBeNull();
  });
});
