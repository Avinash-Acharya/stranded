import { jwtVerify } from "jose";
import { describe, expect, it } from "vitest";
import { signEndUserToken } from "./end-user-token";

// mintEndUserToken itself needs a real D1 binding (via createAuth/
// resolveTeamIdBySlug/upsertEndUser) and stays untested here, same posture
// as mintAgentToken - see vitest.config.ts's own comment on why a D1-backed
// function is not faked convincingly enough to be worth it. signEndUserToken
// is pure given a secret, so it gets the same coverage identity.test.ts
// already gives resolveIdentity's claim shape, from the other side.

const SECRET = "test-secret-do-not-use-in-real-env";
const env = { AGENT_TOKEN_SECRET: SECRET } as CloudflareEnv;

describe("signEndUserToken", () => {
  it("carries typ, sub, teamId and agentName, and no role/maxAgents", async () => {
    const token = await signEndUserToken(
      { endUserId: "eu_1", teamId: "team_a", agentName: "support_bot" },
      env,
    );
    const { payload } = await jwtVerify(token, new TextEncoder().encode(SECRET));
    expect(payload.typ).toBe("end_user");
    expect(payload.sub).toBe("eu_1");
    expect(payload.teamId).toBe("team_a");
    expect(payload.agentName).toBe("support_bot");
    expect(payload.role).toBeUndefined();
    expect(payload.maxAgents).toBeUndefined();
    expect(payload.teamSlug).toBeUndefined();
  });

  it("carries teamSlug only when passed, omitted otherwise", async () => {
    const withSlug = await signEndUserToken(
      { endUserId: "eu_1", teamId: "team_a", agentName: "support_bot", teamSlug: "acme" },
      env,
    );
    const { payload } = await jwtVerify(withSlug, new TextEncoder().encode(SECRET));
    expect(payload.teamSlug).toBe("acme");
  });

  it("sets the same issuer/audience as builder tokens, so one resolver can check both", async () => {
    const token = await signEndUserToken(
      { endUserId: "eu_1", teamId: "team_a", agentName: "support_bot" },
      env,
    );
    const { payload } = await jwtVerify(token, new TextEncoder().encode(SECRET));
    expect(payload.iss).toBe("stranded-web");
    expect(payload.aud).toBe("stranded-agent");
  });
});
