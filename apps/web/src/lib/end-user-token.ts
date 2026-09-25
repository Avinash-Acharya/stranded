import { SignJWT } from "jose";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/lib/db/schema";
import { createAuth } from "@/lib/auth";
import { AGENT_TOKEN_AUDIENCE, AGENT_TOKEN_ISSUER, AGENT_TOKEN_TTL_SECONDS } from "@/lib/agent-token";
import { grantInitialEntitlement, upsertEndUser } from "@/lib/end-user";
import { findEndUserTeamBySlug } from "@/lib/my-agents";
import { resolveTeamIdBySlug } from "@/lib/team-lookup";

/**
 * End-user auth (pivot doc §8, build-order item 2, 14 Sep 2026) - a sibling
 * to agent-token.ts, not a branch inside it. The claim shapes are different
 * enough (no role, no maxAgents; a session-without-membership check instead
 * of session-with-active-org) that forcing them through mintAgentToken would
 * mean threading an isEndUser flag through every branch there. Same
 * "signAgentToken pulled out of mintAgentToken so a second identity path can
 * reuse the JWT construction" precedent this file follows one level further.
 */

export async function signEndUserToken(
  identity: { endUserId: string; teamId: string; agentName: string; teamSlug?: string; member?: boolean },
  env: CloudflareEnv,
): Promise<string> {
  const secret = new TextEncoder().encode(env.AGENT_TOKEN_SECRET);
  return new SignJWT({
    typ: "end_user",
    teamId: identity.teamId,
    // Same claim NAME as the builder token's agentName, deliberately - so
    // apps/agent's code reads one field regardless of typ. Deliberately no
    // role, no maxAgents: an end-user token can never create an agent or be
    // checked against the per-team agent-count ceiling, so those claims
    // simply don't exist on this shape.
    agentName: identity.agentName,
    ...(identity.teamSlug ? { teamSlug: identity.teamSlug } : {}),
    ...(identity.member ? { member: true } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(identity.endUserId)
    .setIssuer(AGENT_TOKEN_ISSUER)
    .setAudience(AGENT_TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${AGENT_TOKEN_TTL_SECONDS}s`)
    .sign(secret);
}

export type MintedEndUserToken =
  /** `endUserId` is returned (17 Sep 2026) so a caller can act for THIS
   *  customer without re-deriving them from the session - the free-tier
   *  claim on the chat mint needs it, and re-resolving it would be a second
   *  lookup that could disagree with the one the token was signed from. It
   *  is the id, never anything derived from their Google account. */
  | { ok: true; token: string; teamId: string; endUserId: string }
  | { ok: false; status: number; error: string };

/**
 * A token for a team this person is ALREADY a customer of (per-customer
 * dashboard and the end-user MCP endpoint, 15 Sep 2026).
 *
 * THE DIFFERENCE FROM `mintEndUserToken` BELOW IS THE POINT, and it is not
 * cosmetic. That one is the public chat page's mint and is deliberately
 * self-provisioning: a stranger opening `/acme/triage` gets an `end_user` row
 * written on the spot, because that first visit *is* the signup. This one
 * refuses instead. Every caller of this is asking about a relationship that
 * must already exist ("my connections", "my usage", "my agents"), so creating
 * one here would enroll somebody into a team they have never used as a side
 * effect of a read - and, on the MCP endpoint, would turn "connect your coding
 * agent" into a way to mint a live token for any team slug in the product.
 *
 * NO `agentName`, deliberately. A dashboard spans every agent in a team, and
 * an MCP client names its target per call, so there is no single agent this
 * token is "for". The claim is still present and still a string (`""`) because
 * `resolveEndUserIdentity` requires one; what it is NOT is a default that a
 * route could silently fall back to. A route on the other side that needs an
 * agent takes it as a parameter and validates it against the team's real
 * registry - which is the same enforcement point the chat path uses, since the
 * `agentName` claim was never the authorization boundary there either.
 *
 * Also no entitlement write, for the same reason: `grantInitialEntitlement` is
 * a first-visit event and this is not a first visit.
 */
export async function mintEndUserTeamToken(
  env: CloudflareEnv,
  headers: Headers,
  params: { teamSlug: string },
): Promise<MintedEndUserToken> {
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers });
  if (!session) return { ok: false, status: 401, error: "unauthenticated" };

  const team = await findEndUserTeamBySlug(env.DB, {
    userId: session.user.id,
    slug: params.teamSlug,
  });
  // 404 rather than 403, and deliberately the same answer for "no such team"
  // and "you have never used it" - this is reachable by anyone signed in, so
  // separating the two would make it a probe for which team slugs exist.
  if (!team) {
    return { ok: false, status: 404, error: `You do not use any agents from "${params.teamSlug}".` };
  }

  const teamId = await resolveTeamIdBySlug(env.DB, team.slug);
  if (!teamId) return { ok: false, status: 404, error: `No team "${params.teamSlug}"` };

  const token = await signEndUserToken(
    { endUserId: team.endUserId, teamId: teamId.teamId, agentName: "", teamSlug: team.slug },
    env,
  );
  return { ok: true, token, teamId: teamId.teamId, endUserId: team.endUserId };
}

export async function mintEndUserToken(
  env: CloudflareEnv,
  headers: Headers,
  params: { teamSlug: string; agentName: string },
): Promise<MintedEndUserToken> {
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers });
  if (!session) return { ok: false, status: 401, error: "unauthenticated" };

  // Deliberately "is there a session" only - not "does it have an active
  // organization", the check mintAgentToken makes. An end user has no
  // membership to activate; requiring one here would refuse every end user
  // who isn't also a builder somewhere.
  const team = await resolveTeamIdBySlug(env.DB, params.teamSlug);
  if (!team) return { ok: false, status: 404, error: `No team "${params.teamSlug}"` };

  // agentName is NOT validated against the team's real agent roster here -
  // same deliberate gap mintAgentToken already has. team_agents lives in
  // agent-side DO SQLite, not D1; apps/agent's agentNamesForFanout check is
  // the real enforcement point for both token types.
  const { id: endUserId, firstSeen } = await upsertEndUser(env.DB, {
    organizationId: team.teamId,
    userId: session.user.id,
  });
  if (firstSeen) {
    await grantInitialEntitlement(env.DB, { endUserId, agentName: params.agentName });
  }

  // The team's own people testing their agent as a customer are not
  // customers, and are not billed as one (25 Sep 2026, TeamDO member_end_user).
  const [membership] = await drizzle(env.DB, { schema })
    .select({ id: schema.member.id })
    .from(schema.member)
    .where(and(eq(schema.member.organizationId, team.teamId), eq(schema.member.userId, session.user.id)))
    .limit(1);

  const token = await signEndUserToken(
    { endUserId, teamId: team.teamId, agentName: params.agentName, teamSlug: params.teamSlug, member: Boolean(membership) },
    env,
  );
  return { ok: true, token, teamId: team.teamId, endUserId };
}
