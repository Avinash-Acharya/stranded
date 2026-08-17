import { SignJWT } from "jose";
import { createAuth } from "@/lib/auth";

export const AGENT_TOKEN_TTL_SECONDS = 5 * 60;

export type MintedAgentToken =
  | { ok: true; token: string; teamId: string; role: string }
  | { ok: false; status: number; error: string };

// The mint pattern originally written in api/agent-token/route.ts (Block 7),
// pulled out so the Block 8 /api/team/* proxy routes don't each re-derive
// session -> teamId -> role -> JWT by hand. createAuth(env) is still called
// fresh here every time, per the factory rule (auth.ts) - never cached
// across requests.
export async function mintAgentToken(
  env: CloudflareEnv,
  headers: Headers,
): Promise<MintedAgentToken> {
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers });
  if (!session) return { ok: false, status: 401, error: "unauthenticated" };

  const teamId = session.session.activeOrganizationId;
  if (!teamId) return { ok: false, status: 400, error: "no active organization" };

  const memberRole = await auth.api.getActiveMemberRole({ headers });

  const token = await signAgentToken(
    { userId: session.user.id, teamId, role: memberRole.role },
    env,
  );
  return { ok: true, token, teamId, role: memberRole.role };
}

// KB §14 item 6: pulled out of mintAgentToken() so the inbound-MCP path
// (api/mcp/route.ts) can mint the same capability token from an identity
// resolved a different way - a better-auth mcp-plugin OAuth session, not a
// browser session cookie - without duplicating the JWT construction.
export async function signAgentToken(
  identity: { userId: string; teamId: string; role: string },
  env: CloudflareEnv,
): Promise<string> {
  const secret = new TextEncoder().encode(env.AGENT_TOKEN_SECRET);
  return new SignJWT({ teamId: identity.teamId, role: identity.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(identity.userId)
    .setIssuedAt()
    .setExpirationTime(`${AGENT_TOKEN_TTL_SECONDS}s`)
    .sign(secret);
}
