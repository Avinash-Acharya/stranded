import { describe, expect, it } from "vitest";
import {
  endUserConnectionKind,
  endUserConnections,
  endUserMayConnect,
  pendingConnectionCount,
  type VendorFacts,
} from "./end-user-connections";

const gmail: VendorFacts = {
  id: "gmail",
  label: "Gmail",
  logoUrlDark: null,
  logoUrlLight: null,
  authKind: "oauth",
};
const sentry: VendorFacts = {
  id: "sentry",
  label: "Sentry",
  logoUrlDark: null,
  logoUrlLight: null,
  authKind: "token",
};
const docs: VendorFacts = {
  id: "docs",
  label: "Docs",
  logoUrlDark: null,
  logoUrlLight: null,
  authKind: "none",
};
const vendors = [gmail, sentry, docs];

describe("endUserConnectionKind", () => {
  it("an OAuth vendor is the customer's own to connect", () => {
    expect(endUserConnectionKind("oauth")).toBe("yours");
  });

  it("a token-auth vendor belongs to the operator", () => {
    // Its credential is the team's ONE pasted key. There is nowhere for a
    // second account to go, so there is no honest Connect button to draw.
    expect(endUserConnectionKind("token")).toBe("builder");
  });

  it("a credential-free server needs nobody", () => {
    expect(endUserConnectionKind("none")).toBe("open");
  });
});

describe("endUserMayConnect", () => {
  it("allows an OAuth vendor the builder enabled", () => {
    expect(endUserMayConnect("gmail", { enabledVendorIds: ["gmail"], vendors })).toEqual({
      ok: true,
    });
  });

  it("refuses a vendor the builder never enabled", () => {
    // `enabled_vendors` is a capability grant written only by the builder. A
    // visitor on a public URL must not be able to add one - that would be an
    // end user granting somebody else's agent a new reach.
    const result = endUserMayConnect("gmail", { enabledVendorIds: [], vendors });
    expect(result.ok).toBe(false);
  });

  it("refuses a token-auth vendor even when it is enabled", () => {
    // Connecting would write the team's single shared credential slot, so one
    // customer would overwrite the operator's key for every other customer.
    const result = endUserMayConnect("sentry", { enabledVendorIds: ["sentry"], vendors });
    expect(result).toEqual({
      ok: false,
      error: '"Sentry" is connected by this agent\'s operator, not by you.',
    });
  });

  it("refuses a credential-free vendor - there is nothing to connect", () => {
    expect(endUserMayConnect("docs", { enabledVendorIds: ["docs"], vendors }).ok).toBe(false);
  });

  it("refuses an id that is in the enabled list but matches no known vendor", () => {
    // A stale enabled_vendors entry for a custom server that has since been
    // removed. Fails closed rather than falling through to a connect attempt
    // against an id nothing can resolve.
    const result = endUserMayConnect("ghost", { enabledVendorIds: ["ghost"], vendors });
    expect(result.ok).toBe(false);
  });
});

describe("endUserConnections", () => {
  it("lists only what the builder enabled", () => {
    const rows = endUserConnections({
      enabledVendorIds: ["gmail"],
      vendors,
      serverStates: {},
      brokenIds: [],
    });
    expect(rows.map((r) => r.id)).toEqual(["gmail"]);
  });

  it("reports a half-finished consent flow as not connected", () => {
    // A storage row exists for every connect *attempt*. Calling that
    // "connected" is how someone ends up on a screen whose only button is
    // Disconnect, with no way to finish or retry.
    const rows = endUserConnections({
      enabledVendorIds: ["gmail"],
      vendors,
      serverStates: { gmail: { state: "authenticating", auth_url: "https://x/", error: null } },
      brokenIds: [],
    });
    expect(rows[0].connected).toBe(false);
    expect(rows[0].authUrl).toBe("https://x/");
  });

  it("counts both 'connected' and 'ready' as connected", () => {
    for (const state of ["connected", "ready"]) {
      const rows = endUserConnections({
        enabledVendorIds: ["gmail"],
        vendors,
        serverStates: { gmail: { state, auth_url: null, error: null } },
        brokenIds: [],
      });
      expect(rows[0].connected).toBe(true);
    }
  });

  it("never marks an operator-owned vendor broken at the customer", () => {
    // It may genuinely be broken. It is not this person's to fix, and a
    // "reconnect" prompt they cannot act on is worse than silence.
    const rows = endUserConnections({
      enabledVendorIds: ["sentry"],
      vendors,
      serverStates: { sentry: { state: "ready", auth_url: null, error: null } },
      brokenIds: ["sentry"],
    });
    expect(rows[0].broken).toBe(false);
  });

  it("puts what the customer still has to do first", () => {
    const rows = endUserConnections({
      enabledVendorIds: ["gmail", "sentry", "docs"],
      vendors,
      serverStates: {},
      brokenIds: [],
    });
    expect(rows[0].id).toBe("gmail");
  });

  it("sorts a broken connection back up beside an unconnected one", () => {
    const calendar: VendorFacts = { ...gmail, id: "calendar", label: "Calendar" };
    const rows = endUserConnections({
      enabledVendorIds: ["gmail", "calendar"],
      vendors: [gmail, calendar],
      serverStates: {
        gmail: { state: "ready", auth_url: null, error: null },
        calendar: { state: "ready", auth_url: null, error: null },
      },
      brokenIds: ["calendar"],
    });
    expect(rows.map((r) => r.id)).toEqual(["calendar", "gmail"]);
  });
});

describe("pendingConnectionCount", () => {
  it("counts only accounts this person can actually connect", () => {
    const rows = endUserConnections({
      enabledVendorIds: ["gmail", "sentry", "docs"],
      vendors,
      serverStates: {},
      brokenIds: [],
    });
    expect(pendingConnectionCount(rows)).toBe(1);
  });

  it("counts a broken connection as still pending", () => {
    const rows = endUserConnections({
      enabledVendorIds: ["gmail"],
      vendors,
      serverStates: { gmail: { state: "ready", auth_url: null, error: null } },
      brokenIds: ["gmail"],
    });
    expect(pendingConnectionCount(rows)).toBe(1);
  });

  it("is zero once everything the customer owns is live", () => {
    const rows = endUserConnections({
      enabledVendorIds: ["gmail", "sentry"],
      vendors,
      serverStates: { gmail: { state: "connected", auth_url: null, error: null } },
      brokenIds: [],
    });
    expect(pendingConnectionCount(rows)).toBe(0);
  });
});
