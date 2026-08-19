import { describe, expect, it } from "vitest";
import { VendorMcpOAuthProvider } from "./mcp-oauth-provider";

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

  it("treats a token with no expires_in as unknown, not stale", async () => {
    const provider = makeProvider();
    await provider.saveTokens({ access_token: "a", refresh_token: "r", token_type: "bearer" });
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
