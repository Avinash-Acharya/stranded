import { describe, expect, it } from "vitest";
import {
  VendorMcpOAuthProvider,
  saveStaticOAuthClient,
  ASSUMED_TOKEN_LIFETIME_SECONDS,
  brokenVendorIdsFromKeys,
  createLocalMcpOAuthStorage,
  isDeadGrantError,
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

// A storage two provider instances share, the way one team's TeamDO storage
// is shared by every instance that ever reads it.
function sharedStorage() {
  const data = new Map<string, unknown>();
  return {
    get: (key: string) => Promise.resolve(data.get(key)),
    put: (key: string, value: unknown) => {
      data.set(key, value);
      return Promise.resolve();
    },
    delete: (keys: string | string[]) => {
      for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k);
      return Promise.resolve(true);
    },
    list: () => Promise.resolve(new Map(data)),
  } as unknown as DurableObjectStorage;
}

// The regression that produced "connect it, reload the page, it says
// authenticating again, every time" (5 Sep 2026). The connecting instance has
// the client in memory (server.ts's pendingOAuthClients); the next instance
// does not, because that Map does not survive eviction. Everything the base
// class stores is keyed by clientId, so without recovering it the token is
// looked for under a key built from an unset value and comes back undefined -
// and an SDK that sees no token starts a new consent flow.
describe("VendorMcpOAuthProvider on an instance that did not do the connect", () => {
  /** What server.ts does at connect time: stash in memory, and durably. */
  async function connectOn(storage: DurableObjectStorage) {
    const provider = new VendorMcpOAuthProvider(storage, "team_dev", "https://x.test/cb", {
      github: { clientId: "Iv1.real", clientSecret: "s" },
    });
    provider.serverId = "github";
    await saveStaticOAuthClient(storage, "github", { clientId: "Iv1.real", clientSecret: "s" });
    await provider.saveTokens({ access_token: "a", refresh_token: "r", token_type: "bearer" });
    return provider;
  }

  /** A later instance: same storage, empty in-memory map. */
  function reloadOn(storage: DurableObjectStorage) {
    const provider = new VendorMcpOAuthProvider(storage, "team_dev", "https://x.test/cb", {});
    provider.serverId = "github";
    return provider;
  }

  it("still finds the token the connecting instance saved", async () => {
    const storage = sharedStorage();
    await connectOn(storage);
    expect(await reloadOn(storage).tokens()).toMatchObject({ access_token: "a" });
  });

  it("writes the refreshed token to the same key, not a second one", async () => {
    // A refresh runs on TeamDO, on whichever instance is awake - if it saved
    // under a different key the connect instance's token would go stale and
    // never be replaced.
    const storage = sharedStorage();
    await connectOn(storage);
    const later = reloadOn(storage);
    await later.saveTokens({ access_token: "b", refresh_token: "r2", token_type: "bearer" });
    expect(await reloadOn(storage).tokens()).toMatchObject({ access_token: "b" });
  });

  it("recovers the client information too", async () => {
    const storage = sharedStorage();
    await connectOn(storage);
    expect(await reloadOn(storage).clientInformation()).toMatchObject({ client_id: "Iv1.real" });
  });

  it("reads and writes the broken mark under the recovered client", async () => {
    const storage = sharedStorage();
    await connectOn(storage);
    await reloadOn(storage).markBroken();
    expect(await reloadOn(storage).isBroken()).toBe(true);
    // And a real reconnect clears it, wherever it runs.
    await connectOn(storage);
    expect(await reloadOn(storage).isBroken()).toBe(false);
  });

  it("answers safely for a vendor that was never connected at all", async () => {
    // Nothing stashed, nothing stored: no throw, no false positive.
    const storage = sharedStorage();
    const fresh = new VendorMcpOAuthProvider(storage, "team_dev", "https://x.test/cb", {});
    fresh.serverId = "sentry";
    expect(await fresh.tokens()).toBeUndefined();
    expect(await fresh.isBroken()).toBe(false);
    await expect(fresh.markBroken()).resolves.toBeUndefined();
    expect(await fresh.needsProactiveRefresh()).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Per-agent scoping (Sep 2026)
//
// Reproduced before the fix and kept as the guard: two agents on one team used
// to share a single OAuth grant per vendor, so connecting GitHub as one agent
// silently connected it as every agent, and a second GitHub account had
// nowhere to live. These tests pin the three properties that fix rests on -
// isolation between agents, one account per agent, and the read-only fallback
// that stops the change logging every existing team out of every connection.

// A shared backing store, so two scoped views can be checked against each
// other the way two agents on one Team DO actually are.
function sharedStore() {
  const data = new Map<string, unknown>();
  const storage = {
    get: (key: string) => Promise.resolve(data.get(key)),
    put: (key: string, value: unknown) => {
      data.set(key, value);
      return Promise.resolve();
    },
    delete: (keys: string | string[]) => {
      for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k);
      return Promise.resolve(true);
    },
    list: ({ prefix }: { prefix: string }) =>
      Promise.resolve(new Map([...data].filter(([k]) => k.startsWith(prefix)))),
  } as unknown as DurableObjectStorage;
  return { data, storage };
}

describe("per-agent vendor OAuth scoping", () => {
  it("keeps two agents' grants for the same vendor apart", async () => {
    const { storage } = sharedStore();
    const alice = createLocalMcpOAuthStorage(storage, "researcher");
    const bob = createLocalMcpOAuthStorage(storage, "migrations");

    await alice.put("/team_dev/github/cid/token", { access_token: "alice" });
    await bob.put("/team_dev/github/cid/token", { access_token: "bob" });

    expect(await alice.get("/team_dev/github/cid/token")).toEqual({ access_token: "alice" });
    expect(await bob.get("/team_dev/github/cid/token")).toEqual({ access_token: "bob" });
  });

  it("writes under a per-agent prefix, never the bare key", async () => {
    const { data, storage } = sharedStore();
    await createLocalMcpOAuthStorage(storage, "researcher").put("/team_dev/github/cid/token", {
      access_token: "a",
    });
    expect([...data.keys()]).toEqual(["/a/researcher/team_dev/github/cid/token"]);
    expect(data.has("/team_dev/github/cid/token")).toBe(false);
  });

  it("holds exactly one account per agent per vendor - a second connect replaces the first", async () => {
    const { data, storage } = sharedStore();
    const alice = createLocalMcpOAuthStorage(storage, "researcher");
    await alice.put("/team_dev/github/cid/token", { access_token: "first" });
    await alice.put("/team_dev/github/cid/token", { access_token: "second" });
    // The key is deterministic, so there is nowhere for a second account to
    // accumulate. This is the enforcement - there is no count check anywhere.
    expect([...data.keys()]).toHaveLength(1);
    expect(await alice.get("/team_dev/github/cid/token")).toEqual({ access_token: "second" });
  });

  it("falls back to a legacy team-wide grant when the agent has none", async () => {
    const { storage } = sharedStore();
    await storage.put("/team_dev/github/cid/token", { access_token: "legacy" });
    const alice = createLocalMcpOAuthStorage(storage, "researcher");
    expect(await alice.get("/team_dev/github/cid/token")).toEqual({ access_token: "legacy" });
  });

  it("stops falling back once the agent connects its own account", async () => {
    const { storage } = sharedStore();
    await storage.put("/team_dev/github/cid/token", { access_token: "legacy" });
    const alice = createLocalMcpOAuthStorage(storage, "researcher");
    await alice.put("/team_dev/github/cid/token", { access_token: "mine" });
    expect(await alice.get("/team_dev/github/cid/token")).toEqual({ access_token: "mine" });
    // ...and the other agent is still on the legacy grant, undisturbed.
    const bob = createLocalMcpOAuthStorage(storage, "migrations");
    expect(await bob.get("/team_dev/github/cid/token")).toEqual({ access_token: "legacy" });
  });

  it("never deletes the legacy grant another agent is still using", async () => {
    const { storage } = sharedStore();
    await storage.put("/team_dev/github/cid/token", { access_token: "legacy" });
    const alice = createLocalMcpOAuthStorage(storage, "researcher");
    await alice.put("/team_dev/github/cid/token", { access_token: "mine" });
    await alice.delete("/team_dev/github/cid/token");
    // Alice is disconnected back to the fallback; Bob never noticed.
    expect(await alice.get("/team_dev/github/cid/token")).toEqual({ access_token: "legacy" });
    expect(
      await createLocalMcpOAuthStorage(storage, "migrations").get("/team_dev/github/cid/token"),
    ).toEqual({ access_token: "legacy" });
  });

  it("lists scoped and legacy entries under the keys the caller wrote", async () => {
    const { storage } = sharedStore();
    await storage.put("/team_dev/sentry/cid/broken", true);
    const alice = createLocalMcpOAuthStorage(storage, "researcher");
    await alice.put("/team_dev/github/cid/broken", true);
    const listed = await alice.list({ prefix: "/team_dev/" });
    // The base provider builds these keys itself and would not recognise a
    // prefix it never wrote, so the scope has to come back off on the way out.
    expect(new Set(listed.keys())).toEqual(
      new Set(["/team_dev/github/cid/broken", "/team_dev/sentry/cid/broken"]),
    );
  });

  it("an unscoped view is byte-for-byte the old behaviour", async () => {
    const { data, storage } = sharedStore();
    const legacy = createLocalMcpOAuthStorage(storage);
    await legacy.put("/team_dev/github/cid/token", { access_token: "a" });
    expect([...data.keys()]).toEqual(["/team_dev/github/cid/token"]);
    expect(await legacy.get("/team_dev/github/cid/token")).toEqual({ access_token: "a" });
  });
});

// ---------------------------------------------------------------------------
// Per-END-USER scoping (15 Sep 2026)
//
// The rule these pin down is the one that decides whether a customer talking
// to a hosted agent reads their own connected account or the builder's. There
// is no UI, no log line and no error when it goes wrong - a borrowed grant
// simply works - so it is worth more tests than it looks like it needs.

describe("per-end-user vendor OAuth scoping", () => {
  const forUser = (id: string) => `support-bot/u/${id}`;

  it("keeps two end users' accounts for the same vendor apart", async () => {
    const { storage } = sharedStore();
    const one = createLocalMcpOAuthStorage(storage, forUser("eu_1"));
    const two = createLocalMcpOAuthStorage(storage, forUser("eu_2"));

    await one.put("/team_dev/github/cid/token", { access_token: "one" });
    await two.put("/team_dev/github/cid/token", { access_token: "two" });

    expect(await one.get("/team_dev/github/cid/token")).toEqual({ access_token: "one" });
    expect(await two.get("/team_dev/github/cid/token")).toEqual({ access_token: "two" });
  });

  it("an end user with no grant reads NOTHING, never the legacy team-wide one", async () => {
    // The whole point. Before end-user scoping existed this read would have
    // returned the builder's token, and the customer's agent would have been
    // quietly operating the builder's account.
    const { storage } = sharedStore();
    await storage.put("/team_dev/github/cid/token", { access_token: "the builder's" });
    const visitor = createLocalMcpOAuthStorage(storage, forUser("eu_1"));
    expect(await visitor.get("/team_dev/github/cid/token")).toBeUndefined();
  });

  it("an end user with no grant does not read the BUILDER's scoped grant either", async () => {
    const { storage } = sharedStore();
    await createLocalMcpOAuthStorage(storage, "support-bot").put("/team_dev/github/cid/token", {
      access_token: "the builder's",
    });
    const visitor = createLocalMcpOAuthStorage(storage, forUser("eu_1"));
    expect(await visitor.get("/team_dev/github/cid/token")).toBeUndefined();
  });

  it("listing for an end user shows only their own entries", async () => {
    const { storage } = sharedStore();
    await storage.put("/team_dev/sentry/cid/broken", true);
    await createLocalMcpOAuthStorage(storage, "support-bot").put("/team_dev/slack/cid/broken", true);
    const visitor = createLocalMcpOAuthStorage(storage, forUser("eu_1"));
    await visitor.put("/team_dev/github/cid/broken", true);

    const listed = await visitor.list({ prefix: "/team_dev/" });
    // A "needs reconnecting" badge is drawn from this list. Showing the
    // builder's broken Sentry to a customer would send them to redo a consent
    // flow for an account they do not have.
    expect([...listed.keys()]).toEqual(["/team_dev/github/cid/broken"]);
  });

  it("an end user disconnecting leaves the builder's grant untouched", async () => {
    const { storage } = sharedStore();
    const builder = createLocalMcpOAuthStorage(storage, "support-bot");
    await builder.put("/team_dev/github/cid/token", { access_token: "the builder's" });
    const visitor = createLocalMcpOAuthStorage(storage, forUser("eu_1"));
    await visitor.put("/team_dev/github/cid/token", { access_token: "mine" });

    await visitor.delete("/team_dev/github/cid/token");

    expect(await visitor.get("/team_dev/github/cid/token")).toBeUndefined();
    expect(await builder.get("/team_dev/github/cid/token")).toEqual({
      access_token: "the builder's",
    });
  });

  it("every end-user key nests under the agent's own prefix, so deleting the agent sweeps them", async () => {
    // TeamDO.purgeAgentOAuthGrants deletes `/a/<name>/` and relies on this.
    const { data, storage } = sharedStore();
    await createLocalMcpOAuthStorage(storage, "support-bot").put("/team_dev/github/cid/token", 1);
    await createLocalMcpOAuthStorage(storage, forUser("eu_1")).put("/team_dev/github/cid/token", 2);
    await createLocalMcpOAuthStorage(storage, forUser("eu_2")).put("/team_dev/github/cid/token", 3);

    expect([...data.keys()].every((k) => k.startsWith("/a/support-bot/"))).toBe(true);
    expect([...data.keys()]).toHaveLength(3);
  });

  it("the builder's own scope still falls back, so nothing existing changed", async () => {
    const { storage } = sharedStore();
    await storage.put("/team_dev/github/cid/token", { access_token: "legacy" });
    expect(
      await createLocalMcpOAuthStorage(storage, "support-bot").get("/team_dev/github/cid/token"),
    ).toEqual({ access_token: "legacy" });
  });
});

// ---------------------------------------------------------------------------
// A dead grant has to be recoverable (Sep 2026)
//
// Reported live: Connect on GitHub answering `Failed to connect to "github":
// Failed to connect to MCP server at https://api.githubcopilot.com/mcp/: The
// refresh token passed is incorrect or expired.` - every time, with no way out
// of it from any product surface. These are the classifier's spec.

describe("isDeadGrantError", () => {
  it("recognises the exact message GitHub's dead refresh token produces", () => {
    // Verbatim, wrapper included, as connectVendor's catch sees it.
    expect(
      isDeadGrantError(
        new Error(
          "Failed to connect to MCP server at https://api.githubcopilot.com/mcp/: " +
            "The refresh token passed is incorrect or expired.",
        ),
      ),
    ).toBe(true);
  });

  it("recognises the standard code, and GitHub's own", () => {
    // The description is what usually reaches us; the bare code is what is
    // left when a vendor sends no description at all.
    expect(isDeadGrantError("invalid_grant")).toBe(true);
    expect(isDeadGrantError("bad_refresh_token")).toBe(true);
    expect(isDeadGrantError({ message: "The refresh token is invalid" })).toBe(true);
    expect(isDeadGrantError("The refresh token has been revoked")).toBe(true);
  });

  it("leaves every other connect failure alone", () => {
    // None of these mean the stored credential is bad, and clearing it for
    // them would cost a working connection a consent round trip - or hide a
    // real outage behind a re-login prompt.
    expect(isDeadGrantError(new Error("fetch failed"))).toBe(false);
    expect(isDeadGrantError(new Error("HTTP 503: service unavailable"))).toBe(false);
    expect(isDeadGrantError(new Error("OAuth configuration incomplete: missing authUrl"))).toBe(
      false,
    );
    expect(isDeadGrantError(new Error("MCP server \"github\" is in failed state"))).toBe(false);
    expect(isDeadGrantError(null)).toBe(false);
    expect(isDeadGrantError("")).toBe(false);
  });

  it("does not fire on a refresh token merely being mentioned", () => {
    // "refresh token" plus a verdict on it, never one or the other - a tool
    // error quoting a branch called `expired` must not wipe a grant.
    expect(isDeadGrantError("no refresh token was issued for this grant")).toBe(false);
    expect(isDeadGrantError("Repository 'expired-experiments' not found")).toBe(false);
  });
});

describe("clearing a dead grant", () => {
  it("removes the token, so the next connect starts a consent flow instead of a refresh", async () => {
    const storage = sharedStorage();
    const provider = new VendorMcpOAuthProvider(storage, "team_dev", "https://x.test/cb", {
      github: { clientId: "Iv1.real", clientSecret: "s" },
    });
    provider.serverId = "github";
    await saveStaticOAuthClient(storage, "github", { clientId: "Iv1.real", clientSecret: "s" });
    await provider.saveTokens({ access_token: "a", refresh_token: "dead", token_type: "bearer" });

    await provider.invalidateCredentials("all");
    expect(await provider.tokens()).toBeUndefined();
  });

  it("clears on an instance that did not do the connect", async () => {
    // The case that matters: a human clicking Reconnect lands on whichever
    // instance is awake, and its in-memory static-client map is empty. Before
    // ensureClientId ran here, the delete was computed from an unset clientId
    // and threw the key away instead of the token.
    const storage = sharedStorage();
    const connecting = new VendorMcpOAuthProvider(storage, "team_dev", "https://x.test/cb", {
      github: { clientId: "Iv1.real", clientSecret: "s" },
    });
    connecting.serverId = "github";
    await saveStaticOAuthClient(storage, "github", { clientId: "Iv1.real", clientSecret: "s" });
    await connecting.saveTokens({ access_token: "a", refresh_token: "dead", token_type: "bearer" });

    const later = new VendorMcpOAuthProvider(storage, "team_dev", "https://x.test/cb", {});
    later.serverId = "github";
    await later.invalidateCredentials("all");

    expect(await connecting.tokens()).toBeUndefined();
  });

  it("reports the token's key, so a caller can tell a scoped grant from the legacy one", async () => {
    // What clearVendorOAuthGrant (team.ts) needs and tokens() cannot answer:
    // the scoped storage falls back to the team-wide key on read, so only the
    // raw key distinguishes "this agent's own grant" from "the one it borrows".
    const storage = sharedStorage();
    const provider = new VendorMcpOAuthProvider(storage, "team_dev", "https://x.test/cb", {
      github: { clientId: "Iv1.real", clientSecret: "s" },
    });
    provider.serverId = "github";
    expect(await provider.tokenStorageKey()).toBe("/team_dev/github/Iv1.real/token");

    const unknown = new VendorMcpOAuthProvider(storage, "team_dev", "https://x.test/cb", {});
    unknown.serverId = "sentry";
    expect(await unknown.tokenStorageKey()).toBeNull();
  });

  it("clearing one agent's grant leaves another agent's alone", async () => {
    const { storage } = sharedStore();
    const alice = createLocalMcpOAuthStorage(storage, "researcher");
    const bob = createLocalMcpOAuthStorage(storage, "migrations");
    for (const [store, who] of [
      [alice, "alice"],
      [bob, "bob"],
    ] as const) {
      await saveStaticOAuthClient(store, "github", { clientId: "cid", clientSecret: "s" });
      const p = new VendorMcpOAuthProvider(store, "team_dev", "https://x.test/cb", {});
      p.serverId = "github";
      await p.saveTokens({ access_token: who, refresh_token: "r", token_type: "bearer" });
    }
    const aliceProvider = new VendorMcpOAuthProvider(alice, "team_dev", "https://x.test/cb", {});
    aliceProvider.serverId = "github";
    await aliceProvider.invalidateCredentials("all");

    const bobProvider = new VendorMcpOAuthProvider(bob, "team_dev", "https://x.test/cb", {});
    bobProvider.serverId = "github";
    expect(await bobProvider.tokens()).toMatchObject({ access_token: "bob" });
  });
});
