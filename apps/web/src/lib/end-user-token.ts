import { SignJWT } from "jose";
import { createAuth } from "@/lib/auth";
import { AGENT_TOKEN_AUDIENCE, AGENT_TOKEN_ISSUER, AGENT_TOKEN_TTL_SECONDS } from "@/lib/agent-token";
import { grantInitialEntitlement, upsertEndUser } from "@/lib/end-user";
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
  identity: { endUserId: string; teamId: string; agentName: string; teamSlug?: string },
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
  | { ok: true; token: string; teamId: string }
  | { ok: false; status: number; error: string };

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

  const token = await signEndUserToken(
    { endUserId, teamId: team.teamId, agentName: params.agentName, teamSlug: params.teamSlug },
    env,
  );
  return { ok: true, token, teamId: team.teamId };
}
