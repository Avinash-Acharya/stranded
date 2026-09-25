import { jwtVerify, SignJWT } from "jose";
import { createAuth } from "@/lib/auth";
import { limitsForPlan, teamPlan } from "@/lib/plan";

export const AGENT_TOKEN_TTL_SECONDS = 5 * 60;

// Who minted this token and who may spend it (9 Sep 2026). One secret with
// one consumer today, so nothing was broken without them - but an unscoped
// HS256 bearer is valid anywhere `AGENT_TOKEN_SECRET` is ever used, and the
// day that secret gets reused for a second purpose is the day that matters.
// Cheap to add now, impossible to add retroactively without a flag day.
//
// Duplicated as literals in apps/agent's identity.ts rather than shared: the
// two Workers deliberately share no code, same rule as PRIMARY_AGENT_NAME.
// If either string changes, both sides change in the same deploy.
export const AGENT_TOKEN_ISSUER = "stranded-web";
export const AGENT_TOKEN_AUDIENCE = "stranded-agent";

// Task 3 of the onboarding redesign: `apps/agent` never reads D1 directly
// (CLAUDE.md), so the per-team agent-count ceiling has to arrive as a signed
// claim on the capability token, sourced here where D1 access actually
// lives.
//
// Sep 2026: this is now a real lookup. It used to return the `scale`
// (unlimited) ceiling unconditionally, because there was no plan column to
// read and capping every team at the free-tier 1 agent would have been worse
// than not capping at all. `user.plan` (schema.ts) is that column, so the
// "one-line change" the old comment promised is this - the tier map itself
// moved to lib/plan.ts, which is shared with the member cap.
//
// One extra indexed D1 read per mint, on a path that already does a session
// lookup and a role lookup. Proportionate, and deliberately not cached: a
// stale ceiling here is a stale *authorisation*, and this token is only
// valid for five minutes anyway.
async function resolveMaxAgents(env: CloudflareEnv, teamId: string): Promise<number> {
  return limitsForPlan(await teamPlan(env.DB, teamId)).maxAgents;
}

export type MintedAgentToken =
  | { ok: true; token: string; teamId: string; role: string; email: string }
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
  return { ok: true, token, teamId, role: memberRole.role, email: session.user.email };
}

// KB §14 item 6: pulled out of mintAgentToken() so the inbound-MCP path
// (api/mcp/route.ts) can mint the same capability token from an identity
// resolved a different way - a better-auth mcp-plugin OAuth session, not a
// browser session cookie - without duplicating the JWT construction.
export async function signAgentToken(
  identity: {
    userId: string;
    teamId: string;
    role: string;
    agentName?: string;
    // The team's slug, so `agent` can say WHICH team a connection is for.
    //
    // Same reason maxAgents is a claim: apps/agent never reads D1, and
    // TeamDO stores the soul, the agent registry, memory and activity but
    // not the team's own name - so this is the only way that Worker can
    // learn it. `teamId` has always been on the token and is useless for
    // this: it is an opaque better-auth organization id.
    //
    // Only the inbound-MCP path passes it, and deliberately so. It exists
    // for one job - a person in several teams connects the MCP endpoint once
    // per team, and every connection otherwise describes itself identically,
    // so the model's only signal is whatever the human typed after
    // `claude mcp add`. Every other mint site here is a browser-session
    // proxy route that never reads the claim, and populating it there would
    // buy a D1 lookup per mint for nothing.
    teamSlug?: string;
  },
  env: CloudflareEnv,
): Promise<string> {
  const secret = new TextEncoder().encode(env.AGENT_TOKEN_SECRET);
  return new SignJWT({
    // Explicit rather than implicit-by-absence (14 Sep 2026, end-user auth):
    // end-user-token.ts's sibling mint path sets "end_user" on the same
    // secret, and apps/agent's identity.ts tells the two apart by this
    // field. A builder token minted before this claim existed has no `typ`
    // at all - resolveIdentity() treats that the same as "builder" (the
    // same lenient two-phase pattern as iss/aud below), so this is additive,
    // not a flag day.
    typ: "builder",
    teamId: identity.teamId,
    role: identity.role,
    maxAgents: await resolveMaxAgents(env, identity.teamId),
    // Omitted rather than sent as null when absent - a token that never
    // carries it is byte-identical to one minted before this claim existed.
    ...(identity.teamSlug ? { teamSlug: identity.teamSlug } : {}),
    // Literal default, not an import of apps/agent's PRIMARY_AGENT_NAME -
    // the two Workers deliberately share no code (CLAUDE.md), same reason
    // chat/page.tsx's own CURRENT_AGENT_NAME constant is a literal too.
    agentName: identity.agentName ?? "agent_default",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(identity.userId)
    .setIssuer(AGENT_TOKEN_ISSUER)
    .setAudience(AGENT_TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${AGENT_TOKEN_TTL_SECONDS}s`)
    .sign(secret);
}

/**
 * The team named by a call FROM the agent Worker to one of `web`'s internal
 * routes, or null. The token is the other direction's (iss stranded-agent,
 * aud stranded-web) and typed per route, so neither a chat token nor a token
 * minted for another internal route is accepted.
 */
export async function verifyAgentCall(
  request: Request,
  env: { AGENT_TOKEN_SECRET: string },
  typ: string,
): Promise<string | null> {
  const header = request.headers.get("Authorization") ?? "";
  if (!header.startsWith("Bearer ")) return null;
  try {
    const { payload } = await jwtVerify(
      header.slice(7),
      new TextEncoder().encode(env.AGENT_TOKEN_SECRET),
      { algorithms: ["HS256"], issuer: "stranded-agent", audience: "stranded-web" },
    );
    return payload.typ === typ && typeof payload.teamId === "string" ? payload.teamId : null;
  } catch {
    return null;
  }
}
