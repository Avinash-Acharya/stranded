import { SignJWT } from "jose";
import { createAuth } from "@/lib/auth";

export const AGENT_TOKEN_TTL_SECONDS = 5 * 60;

// Task 3 of the onboarding redesign: `apps/agent` never reads D1 directly
// (CLAUDE.md), so the per-team agent-count ceiling has to arrive as a signed
// claim on the capability token, sourced here where D1 access actually
// lives. `organization` (schema.ts) has no plan-tier column yet - there is
// no real billing feature to look up, and no way for a team to actually be
// on a paid plan yet - so enforcing KB §11a.1's free-tier ceiling (1 agent)
// right now would cap every team in existence, not just free ones. This map
// exists so wiring in a real tier lookup later is a one-line change in
// resolveMaxAgents, not a new mechanism.
const PLAN_AGENT_LIMITS = {
  free: 1,
  pro: 5,
  // A JWT payload round-trips through JSON, and `JSON.stringify(Infinity)`
  // serializes to `null` - Number.MAX_SAFE_INTEGER is the practical
  // "unlimited" value for this claim instead of the literal Infinity the
  // plan sketch used.
  scale: Number.MAX_SAFE_INTEGER,
} as const satisfies Record<string, number>;

// `teamId` is intentionally unused until a real plan-tier lookup exists -
// kept as a parameter so call sites don't need to change when that lands.
// Returns the `scale` (unlimited) ceiling rather than `free` until billing
// exists: no cap should ship ahead of a plan system able to enforce one.
// Swapping this back to a real per-team lookup (and back to `free` as the
// unconfigured default) is the one-line change the comment above describes.
function resolveMaxAgents(_teamId: string): number {
  return PLAN_AGENT_LIMITS.scale;
}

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
  // Open decision #19: which agent DO the token's holder may open a chat
  // WebSocket against (apps/agent's server.ts validates it against the
  // team's registry before addressing a DO - this is routing, not the
  // security boundary, so an omitted value defaulting to the primary agent
  // is correct for every other api/team/* route that mints a token and
  // never reads this claim at all).
  agentName?: string,
): Promise<MintedAgentToken> {
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers });
  if (!session) return { ok: false, status: 401, error: "unauthenticated" };

  const teamId = session.session.activeOrganizationId;
  if (!teamId) return { ok: false, status: 400, error: "no active organization" };

  const memberRole = await auth.api.getActiveMemberRole({ headers });

  const token = await signAgentToken(
    { userId: session.user.id, teamId, role: memberRole.role, agentName },
    env,
  );
  return { ok: true, token, teamId, role: memberRole.role };
}

// KB §14 item 6: pulled out of mintAgentToken() so the inbound-MCP path
// (api/mcp/route.ts) can mint the same capability token from an identity
// resolved a different way - a better-auth mcp-plugin OAuth session, not a
// browser session cookie - without duplicating the JWT construction.
export async function signAgentToken(
  identity: { userId: string; teamId: string; role: string; agentName?: string },
  env: CloudflareEnv,
): Promise<string> {
  const secret = new TextEncoder().encode(env.AGENT_TOKEN_SECRET);
  return new SignJWT({
    teamId: identity.teamId,
    role: identity.role,
    maxAgents: resolveMaxAgents(identity.teamId),
    // Literal default, not an import of apps/agent's PRIMARY_AGENT_NAME -
    // the two Workers deliberately share no code (CLAUDE.md), same reason
    // chat/page.tsx's own CURRENT_AGENT_NAME constant is a literal too.
    agentName: identity.agentName ?? "agent_default",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(identity.userId)
    .setIssuedAt()
    .setExpirationTime(`${AGENT_TOKEN_TTL_SECONDS}s`)
    .sign(secret);
}
