import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { resolveEndUserIdentity, resolveIdentity } from "./identity";

const SECRET = "test-secret-do-not-use-in-real-env";
const env = { AGENT_TOKEN_SECRET: SECRET };

// Mirrors apps/web/src/lib/agent-token.ts's actual mint logic, not a
// simplified stand-in - the test is only meaningful if it signs tokens the
// same way the real minter does.
function mint(
  claims: {
    teamId?: unknown;
    role?: unknown;
    sub?: string;
    maxAgents?: unknown;
    agentName?: unknown;
    teamSlug?: unknown;
    typ?: unknown;
  },
  opts: { secret?: string; expiresIn?: string } = {},
) {
  const secret = new TextEncoder().encode(opts.secret ?? SECRET);
  let builder = new SignJWT({
    teamId: claims.teamId,
    role: claims.role,
    maxAgents: "maxAgents" in claims ? claims.maxAgents : 1,
    agentName: claims.agentName,
    // Omitted unless the test asks for it, matching the real minter: only
    // the inbound-MCP path sends this claim.
    ...("teamSlug" in claims ? { teamSlug: claims.teamSlug } : {}),
    ...("typ" in claims ? { typ: claims.typ } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("stranded-web")
    .setAudience("stranded-agent")
    .setIssuedAt()
    .setExpirationTime(opts.expiresIn ?? "5m");
  if (claims.sub !== undefined) builder = builder.setSubject(claims.sub);
  return builder.sign(secret);
}

// Mirrors apps/web/src/lib/end-user-token.ts's actual mint logic.
function mintEndUser(
  claims: { teamId?: unknown; sub?: string; agentName?: unknown; teamSlug?: unknown; typ?: unknown; member?: unknown },
  opts: { secret?: string } = {},
) {
  const secret = new TextEncoder().encode(opts.secret ?? SECRET);
  let builder = new SignJWT({
    typ: "typ" in claims ? claims.typ : "end_user",
    teamId: claims.teamId,
    agentName: claims.agentName,
    ...("teamSlug" in claims ? { teamSlug: claims.teamSlug } : {}),
    ...("member" in claims ? { member: claims.member } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("stranded-web")
    .setAudience("stranded-agent")
    .setIssuedAt()
    .setExpirationTime("5m");
  if (claims.sub !== undefined) builder = builder.setSubject(claims.sub);
  return builder.sign(secret);
}

// "query" builds a real WebSocket upgrade, because since 9 Sep 2026 that is
// the only kind of request the `?token=` param is read on at all -
// `requestWithToken(t, "query")` without the Upgrade header would be testing
// a shape the product never sends. "query-no-upgrade" is that shape, kept so
// the restriction itself has a test.
function requestWithToken(
  token: string,
  via: "header" | "query" | "query-no-upgrade" = "header",
) {
  if (via === "header") {
    return new Request("https://agent.example/", {
      headers: { Authorization: `Bearer ${token}` },
    });
  }
  const url = `https://agent.example/?token=${encodeURIComponent(token)}`;
  return via === "query"
    ? new Request(url, { headers: { Upgrade: "websocket" } })
    : new Request(url);
}

describe("resolveIdentity", () => {
  it("resolves a valid Bearer token to the right identity", async () => {
    const token = await mint({ teamId: "team_a", role: "owner", sub: "user_1", maxAgents: 1 });
    const identity = await resolveIdentity(requestWithToken(token, "header"), env);
    expect(identity).toEqual({
      userId: "user_1",
      teamId: "team_a",
      role: "owner",
      maxAgents: 1,
      agentName: "agent_default",
      teamSlug: null,
    });
  });

  // The query param exists because a browser cannot set a header on a
  // WebSocket handshake. Every other request can, so every other request must
  // - a token in a query string is a token in an access log.
  // Two-phase rollout: absent is fine (a token minted before the claims
  // existed, or by a web Worker mid-deploy), wrong is not.
  it("refuses a token with no iss/aud or the wrong ones", async () => {
    const secret = new TextEncoder().encode(env.AGENT_TOKEN_SECRET);
    const base = () =>
      new SignJWT({ teamId: "team_a", role: "owner", maxAgents: 5 })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject("user_1")
        .setIssuedAt()
        .setExpirationTime("5m");

    // Required since 23 Sep 2026 - the lenient mid-deploy window is over.
    const noClaims = await base().sign(secret);
    expect(await resolveIdentity(requestWithToken(noClaims), env)).toBeNull();

    const rightClaims = await base()
      .setIssuer("stranded-web")
      .setAudience("stranded-agent")
      .sign(secret);
    expect(await resolveIdentity(requestWithToken(rightClaims), env)).not.toBeNull();

    const wrongIssuer = await base().setIssuer("somebody-else").sign(secret);
    expect(await resolveIdentity(requestWithToken(wrongIssuer), env)).toBeNull();

    const wrongAudience = await base().setAudience("some-other-worker").sign(secret);
    expect(await resolveIdentity(requestWithToken(wrongAudience), env)).toBeNull();
  });

  it("refuses a ?token= query param on a request that is not a WebSocket upgrade", async () => {
    const token = await mint({ teamId: "team_a", role: "owner", sub: "user_1", maxAgents: 1 });
    expect(await resolveIdentity(requestWithToken(token, "query-no-upgrade"), env)).toBeNull();
  });

  it("accepts an Upgrade header in any case, since RFC 9110 makes it case-insensitive", async () => {
    const token = await mint({ teamId: "team_a", role: "owner", sub: "user_1", maxAgents: 1 });
    const req = new Request(`https://agent.example/?token=${encodeURIComponent(token)}`, {
      headers: { Upgrade: "WebSocket" },
    });
    expect(await resolveIdentity(req, env)).not.toBeNull();
  });

  it("resolves a valid token passed as a WebSocket ?token= query param", async () => {
    const token = await mint({ teamId: "team_b", role: "member", sub: "user_2", maxAgents: 5 });
    const identity = await resolveIdentity(requestWithToken(token, "query"), env);
    expect(identity).toEqual({
      userId: "user_2",
      teamId: "team_b",
      role: "member",
      maxAgents: 5,
      agentName: "agent_default",
      teamSlug: null,
    });
  });

  it("resolves a token's real agentName claim (open decision #19)", async () => {
    const token = await mint({
      teamId: "team_a",
      role: "owner",
      sub: "user_1",
      maxAgents: 1,
      agentName: "invoice_watcher",
    });
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity).toEqual({
      userId: "user_1",
      teamId: "team_a",
      role: "owner",
      maxAgents: 1,
      agentName: "invoice_watcher",
      teamSlug: null,
    });
  });

  it("falls back to agent_default for a non-string agentName claim", async () => {
    const token = await mint({
      teamId: "team_a",
      role: "owner",
      sub: "user_1",
      maxAgents: 1,
      agentName: 42,
    });
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity?.agentName).toBe("agent_default");
  });

  it("rejects an expired token", async () => {
    const token = await mint(
      { teamId: "team_a", role: "owner", sub: "user_1" },
      { expiresIn: "-1s" },
    );
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity).toBeNull();
  });

  it("rejects a token signed with the wrong secret", async () => {
    const token = await mint(
      { teamId: "team_a", role: "owner", sub: "user_1" },
      { secret: "a-completely-different-secret" },
    );
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity).toBeNull();
  });

  it("rejects a token missing teamId", async () => {
    const token = await mint({ role: "owner", sub: "user_1" });
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity).toBeNull();
  });

  it("rejects a token with an invalid role", async () => {
    const token = await mint({ teamId: "team_a", role: "superadmin", sub: "user_1" });
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity).toBeNull();
  });

  it("rejects a request with no token at all", async () => {
    const identity = await resolveIdentity(new Request("https://agent.example/"), env);
    expect(identity).toBeNull();
  });

  it("rejects a token missing maxAgents", async () => {
    const token = await mint({ teamId: "team_a", role: "owner", sub: "user_1", maxAgents: undefined });
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity).toBeNull();
  });

  it("rejects a token with a non-numeric maxAgents", async () => {
    const token = await mint({ teamId: "team_a", role: "owner", sub: "user_1", maxAgents: "5" });
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity).toBeNull();
  });

  it("resolves a token with a very large maxAgents (the 'scale' tier's unlimited stand-in)", async () => {
    const token = await mint({
      teamId: "team_a",
      role: "owner",
      sub: "user_1",
      maxAgents: Number.MAX_SAFE_INTEGER,
    });
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity).toEqual({
      userId: "user_1",
      teamId: "team_a",
      role: "owner",
      maxAgents: Number.MAX_SAFE_INTEGER,
      agentName: "agent_default",
      teamSlug: null,
    });
  });
});

describe("resolveIdentity - the teamSlug claim", () => {
  it("carries the slug an MCP caller connected under", async () => {
    const token = await mint({
      teamId: "team_a",
      role: "owner",
      sub: "user_1",
      teamSlug: "acme",
    });
    expect(await resolveIdentity(requestWithToken(token), env)).toEqual({
      userId: "user_1",
      teamId: "team_a",
      role: "owner",
      maxAgents: 1,
      agentName: "agent_default",
      teamSlug: "acme",
    });
  });

  it("is null when absent, which is every non-MCP mint and every older token", async () => {
    // The claim ships on one mint site only (apps/web's mcp-handler.ts), so
    // "absent" is the ordinary case here, not a migration state to grow out
    // of. Anything reading it degrades to saying nothing.
    const token = await mint({ teamId: "team_a", role: "owner", sub: "user_1" });
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity?.teamSlug).toBeNull();
  });

  it("does not refuse a token carrying a non-string teamSlug", async () => {
    // A display hint, never an authorisation input - so a malformed one
    // costs a label, not the request. Contrast maxAgents, which is a real
    // ceiling and refuses.
    const token = await mint({ teamId: "team_a", role: "owner", sub: "user_1", teamSlug: 42 });
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity).not.toBeNull();
    expect(identity?.teamSlug).toBeNull();
  });

  it("never lets the slug stand in for teamId - the DO name comes from teamId alone", async () => {
    const token = await mint({
      teamId: "team_a",
      role: "owner",
      sub: "user_1",
      teamSlug: "team_b",
    });
    const identity = await resolveIdentity(requestWithToken(token), env);
    expect(identity?.teamId).toBe("team_a");
  });
});

// End-user auth (14 Sep 2026): the two resolvers must be strict inverses,
// each keyed on the same "typ" field in opposite directions.
describe("resolveIdentity - the typ claim", () => {
  it("accepts a token with no typ at all (every mint before this claim existed)", async () => {
    const token = await mint({ teamId: "team_a", role: "owner", sub: "user_1" });
    expect(await resolveIdentity(requestWithToken(token), env)).not.toBeNull();
  });

  it("accepts a token explicitly typed 'builder'", async () => {
    const token = await mint({ teamId: "team_a", role: "owner", sub: "user_1", typ: "builder" });
    expect(await resolveIdentity(requestWithToken(token), env)).not.toBeNull();
  });

  it("refuses an end_user-typed token even if it happens to carry role/maxAgents", async () => {
    const token = await mint({
      teamId: "team_a",
      role: "owner",
      sub: "user_1",
      typ: "end_user",
    });
    expect(await resolveIdentity(requestWithToken(token), env)).toBeNull();
  });
});

describe("resolveEndUserIdentity", () => {
  it("resolves a valid end-user token", async () => {
    const token = await mintEndUser({
      teamId: "team_a",
      sub: "eu_1",
      agentName: "support_bot",
    });
    expect(await resolveEndUserIdentity(requestWithToken(token), env)).toEqual({
      endUserId: "eu_1",
      teamId: "team_a",
      agentName: "support_bot",
      teamSlug: null,
      member: false,
    });
  });

  it("carries teamSlug when the mint set it", async () => {
    const token = await mintEndUser({
      teamId: "team_a",
      sub: "eu_1",
      agentName: "support_bot",
      teamSlug: "acme",
    });
    const identity = await resolveEndUserIdentity(requestWithToken(token), env);
    expect(identity?.teamSlug).toBe("acme");
  });

  it("reads member only when the claim is literally true", async () => {
    const base = { teamId: "team_a", sub: "eu_1", agentName: "support_bot" };
    const yes = await mintEndUser({ ...base, member: true });
    const junk = await mintEndUser({ ...base, member: "true" });
    expect((await resolveEndUserIdentity(requestWithToken(yes), env))?.member).toBe(true);
    expect((await resolveEndUserIdentity(requestWithToken(junk), env))?.member).toBe(false);
  });

  it("rejects a builder token - no typ at all is not accepted here, unlike resolveIdentity", async () => {
    const token = await mint({ teamId: "team_a", role: "owner", sub: "user_1" });
    expect(await resolveEndUserIdentity(requestWithToken(token), env)).toBeNull();
  });

  it("rejects a builder token explicitly typed 'builder'", async () => {
    const token = await mint({ teamId: "team_a", role: "owner", sub: "user_1", typ: "builder" });
    expect(await resolveEndUserIdentity(requestWithToken(token), env)).toBeNull();
  });

  it("rejects a token missing agentName", async () => {
    const token = await mintEndUser({ teamId: "team_a", sub: "eu_1" });
    expect(await resolveEndUserIdentity(requestWithToken(token), env)).toBeNull();
  });

  it("rejects a token missing teamId", async () => {
    const token = await mintEndUser({ sub: "eu_1", agentName: "support_bot" });
    expect(await resolveEndUserIdentity(requestWithToken(token), env)).toBeNull();
  });

  it("rejects a token signed with the wrong secret", async () => {
    const token = await mintEndUser(
      { teamId: "team_a", sub: "eu_1", agentName: "support_bot" },
      { secret: "a-completely-different-secret" },
    );
    expect(await resolveEndUserIdentity(requestWithToken(token), env)).toBeNull();
  });

  it("resolves a token passed as a WebSocket ?token= query param", async () => {
    const token = await mintEndUser({
      teamId: "team_a",
      sub: "eu_1",
      agentName: "support_bot",
    });
    expect(await resolveEndUserIdentity(requestWithToken(token, "query"), env)).not.toBeNull();
  });
});
