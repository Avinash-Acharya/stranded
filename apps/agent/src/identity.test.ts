import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { resolveIdentity } from "./identity";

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
  },
  opts: { secret?: string; expiresIn?: string } = {},
) {
  const secret = new TextEncoder().encode(opts.secret ?? SECRET);
  let builder = new SignJWT({
    teamId: claims.teamId,
    role: claims.role,
    maxAgents: "maxAgents" in claims ? claims.maxAgents : 1,
    agentName: claims.agentName,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(opts.expiresIn ?? "5m");
  if (claims.sub !== undefined) builder = builder.setSubject(claims.sub);
  return builder.sign(secret);
}

function requestWithToken(token: string, via: "header" | "query" = "header") {
  return via === "header"
    ? new Request("https://agent.example/", { headers: { Authorization: `Bearer ${token}` } })
    : new Request(`https://agent.example/?token=${encodeURIComponent(token)}`);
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
    });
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
    });
  });
});
