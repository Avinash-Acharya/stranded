import { describe, expect, it } from "vitest";
import {
  VendorMcpOAuthProvider,
  ASSUMED_TOKEN_LIFETIME_SECONDS,
  brokenVendorIdsFromKeys,
} from "./mcp-oauth-provider";

// Minimal in-memory stand-in for the four DurableObjectStorage methods
// DurableObjectOAuthClientProvider actually calls (get/put/delete/list) -
// see mcp-oauth-provider.ts's own comment on createTeamMcpOAuthStorage for
// why that's the confirmed real surface, not the full interface.
function fakeStorage(): DurableObjectStorage {
  const data = new Map<string, unknown>();
  return {
    get: (key: string) => Promise.resolve(data.get(key)),
    put: (key: string, value: unknown) => {
      data.set(key, value);
      return Promise.resolve();
    },
    delete: (keys: string | string[]) => {
      for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k);
      return Promise.resolve(Array.isArray(keys) ? keys.length : true);
    },
    list: () => Promise.resolve(new Map()),
  } as unknown as DurableObjectStorage;
}

function makeProvider() {
  const provider = new VendorMcpOAuthProvider(fakeStorage(), "team_dev", "https://example.test/callback", {
    github: { clientId: "client_123", clientSecret: "secret_123" },
  });
  provider.serverId = "github";
  return provider;
}

describe("VendorMcpOAuthProvider proactive refresh (KB §9 rule 1)", () => {
  it("is not stale below the elapsed-fraction threshold", async () => {
    const provider = makeProvider();
    // 10 minutes elapsed (obtained "now") out of a 1-hour lifetime is ~17%
    // elapsed - well under the default 75% threshold.
    await provider.saveTokens({
      access_token: "a",
      refresh_token: "r",
      token_type: "bearer",
      expires_in: 60 * 60,
    });
    expect(await provider.needsProactiveRefresh()).toBe(false);
  });

  it("is stale once past the elapsed-fraction threshold, scaling with lifetime", async () => {
    const provider = makeProvider();
    // A short-lived token (10 minutes) stamped as obtained 8 minutes ago is
    // 80% elapsed - past the default 75% threshold even though it still has
    // 2 real minutes left. This is the exact "refresh treadmill" case a
    // flat time-before-expiry window would mishandle differently for a
    // short-lived vs. long-lived token; elapsed-fraction treats them the
    // same proportionally.
    await provider.saveTokens({
      access_token: "a",
      refresh_token: "r",
      token_type: "bearer",
      expires_in: 10 * 60,
    });
    await provider.storage.put(provider.tokenKey(provider.clientId), {
      access_token: "a",
      refresh_token: "r",
      token_type: "bearer",
      expires_in: 10 * 60,
      obtained_at: Date.now() - 8 * 60 * 1000,
    });
    expect(await provider.needsProactiveRefresh()).toBe(true);
    // A caller asking for a looser 90% threshold should not flag the same
    // token yet.
    expect(await provider.needsProactiveRefresh(0.9)).toBe(false);
  });

  it("treats a token with no refresh_token as never proactively refreshable", async () => {
    const provider = makeProvider();
    await provider.saveTokens({ access_token: "a", token_type: "bearer", expires_in: 30 });
    expect(await provider.needsProactiveRefresh()).toBe(false);
  });

  // Sep 2026 behaviour change. This used to assert `false` - a vendor that
  // omitted expires_in was never proactively refreshed at all, so its grant
  // could only ever die mid-turn. A refresh_token is the tell that the access
  // token does expire, so an assumed lifetime is applied instead of giving up.
  it("assumes a lifetime for a refreshable token whose vendor omitted expires_in", async () => {
    const provider = makeProvider();
    await provider.saveTokens({ access_token: "a", refresh_token: "r", token_type: "bearer" });
    expect(await provider.needsProactiveRefresh()).toBe(false);

    // Same token, most of the assumed lifetime gone.
    await provider.storage.put(provider.tokenKey(provider.clientId), {
      access_token: "a",
      refresh_token: "r",
      token_type: "bearer",
      obtained_at: Date.now() - 0.8 * ASSUMED_TOKEN_LIFETIME_SECONDS * 1000,
    });
    expect(await provider.needsProactiveRefresh()).toBe(true);
  });

  it("still never refreshes a token with no refresh_token, expires_in or not", async () => {
    // The guard the assumed lifetime depends on: a genuinely non-expiring
    // token is issued without a refresh_token, and must not be dragged into
    // the assumed-lifetime path.
    const provider = makeProvider();
    await provider.storage.put(provider.tokenKey(provider.clientId), {
      access_token: "a",
      token_type: "bearer",
      obtained_at: Date.now() - 10 * ASSUMED_TOKEN_LIFETIME_SECONDS * 1000,
    });
    expect(await provider.needsProactiveRefresh()).toBe(false);
  });

  it("treats a token saved before obtained_at existed (obtained_at missing) as stale", async () => {
    const provider = makeProvider();
    // Bypass saveTokens to simulate a row written by a pre-upgrade version
    // of this provider that never stamped obtained_at.
    await provider.storage.put(provider.tokenKey(provider.clientId), {
      access_token: "a",
      refresh_token: "r",
      token_type: "bearer",
      expires_in: 3600,
    });
    expect(await provider.needsProactiveRefresh()).toBe(true);
  });
});

describe("VendorMcpOAuthProvider broken-connection marking (KB §9 rule 4)", () => {
  it("is not stale (never attempted) once marked broken, even if otherwise due", async () => {
    const provider = makeProvider();
    await provider.storage.put(provider.tokenKey(provider.clientId), {
      access_token: "a",
      refresh_token: "r",
      token_type: "bearer",
      expires_in: 60,
    });
    expect(await provider.needsProactiveRefresh()).toBe(true);
    await provider.markBroken();
    expect(await provider.isBroken()).toBe(true);
    expect(await provider.needsProactiveRefresh()).toBe(false);
  });

  it("clears a prior broken mark the moment new tokens are saved", async () => {
    const provider = makeProvider();
    await provider.markBroken();
    expect(await provider.isBroken()).toBe(true);
    await provider.saveTokens({
      access_token: "a2",
      refresh_token: "r2",
      token_type: "bearer",
      expires_in: 3600,
    });
    expect(await provider.isBroken()).toBe(false);
  });
});

describe("brokenVendorIdsFromKeys", () => {
  it("reads the vendor out of a real broken key", () => {
    expect(brokenVendorIdsFromKeys(["/team_abc/github/Iv1.deadbeef/broken"])).toEqual(["github"]);
  });

  it("ignores every other key the same prefix returns", () => {
    // A team's OAuth storage is full of these; only the broken marks count.
    expect(
      brokenVendorIdsFromKeys([
        "/team_abc/github/Iv1.x/token",
        "/team_abc/github/Iv1.x/client_info/",
        "/team_abc/github/oauth_discovery",
        "/team_abc/github/state/nonce123",
        "/team_abc/github/Iv1.x/code_verifier",
      ]),
    ).toEqual([]);
  });

  it("dedupes a vendor marked under two client ids", () => {
    // Possible after the platform client is rotated: the old prefix's mark
    // can outlive it, and the vendor should still be named once.
    expect(
      brokenVendorIdsFromKeys([
        "/team_abc/github/old-client/broken",
        "/team_abc/github/new-client/broken",
      ]),
    ).toEqual(["github"]);
  });

  it("reports several vendors at once", () => {
    expect(
      brokenVendorIdsFromKeys([
        "/team_abc/github/c1/broken",
        "/team_abc/sentry/c2/broken",
      ]).sort(),
    ).toEqual(["github", "sentry"]);
  });

  it("guesses nothing when the key shape is not exactly right", () => {
    // A layout change upstream must make this report nothing rather than
    // name the wrong vendor - a false "needs reconnecting" sends someone to
    // redo an OAuth flow for no reason.
    expect(
      brokenVendorIdsFromKeys([
        "/team_abc/github/broken",
        "/team_abc/github/c1/extra/broken",
        "team_abc/github/c1/broken",
        "/team_abc//c1/broken",
        "/team_abc/github/c1/broken/",
        "",
      ]),
    ).toEqual([]);
  });
});
