import { jwtVerify } from "jose";

export interface Identity {
  userId: string;
  teamId: string;
  role: "owner" | "admin" | "member";
  // Task 3 of the onboarding redesign: the per-team agent-count ceiling,
  // sourced from a plan-tier -> limit map on the `web` side (which has D1
  // access) and carried here as a signed claim - `apps/agent` never reads D1
  // directly (CLAUDE.md), so this is the only way it learns the limit.
  maxAgents: number;
  // Open decision #19 (per-agent chat routing): which agent DO the WS
  // upgrade at server.ts's final fallback block should address, carried as
  // a signed claim rather than an unsigned query param so it travels the
  // same way every other identity-derived value on this token does. Not
  // itself the enforcement boundary - server.ts still validates this name
  // against agentNamesForFanout(team.listAgents()) before addressing a DO,
  // the same way every other :name-taking route already does, so a stale or
  // forged claim can't resurrect/address the wrong DO. Defaults to
  // "agent_default" (a string literal, not an import of agent-destroy.ts's
  // PRIMARY_AGENT_NAME - this module stays a pure Request/secret-only unit,
  // same reasoning as the rest of this file's doc comment) for every token
  // minted before this field existed, and for every other mintAgentToken()
  // call site (all of `web`'s api/team/* proxy routes) that never passes
  // one at all.
  agentName: string;
}

/**
 * KB §14a.2/§14b.1: verifies the short-lived capability token minted by
 * `apps/web` after it resolves a real better-auth session — this Worker
 * never reads D1 for auth, it trusts this token and nothing else. Every
 * Durable Object name still derives from this function's output, unchanged
 * from the Day-1 stub's contract.
 *
 * Reads the token from `Authorization: Bearer` for normal HTTP/service-
 * binding calls, or a `?token=` query param for the WebSocket upgrade path
 * specifically — browsers can't set custom headers on a WS handshake, so
 * that's the only place a query param is used.
 *
 * Pulled into its own module (Block 10) so it's unit-testable without a
 * Workers runtime — it only ever touches a `Request` and the token secret,
 * no DO/Workers-only API.
 */
export async function resolveIdentity(
  request: Request,
  env: { AGENT_TOKEN_SECRET: string },
): Promise<Identity | null> {
  const url = new URL(request.url);
  const header = request.headers.get("Authorization");
  const token = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : url.searchParams.get("token");
  if (!token) return null;

  try {
    const secret = new TextEncoder().encode(env.AGENT_TOKEN_SECRET);
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    if (
      typeof payload.sub !== "string" ||
      typeof payload.teamId !== "string" ||
      (payload.role !== "owner" && payload.role !== "admin" && payload.role !== "member") ||
      typeof payload.maxAgents !== "number" ||
      !Number.isFinite(payload.maxAgents)
    ) {
      return null;
    }
    return {
      userId: payload.sub,
      teamId: payload.teamId,
      role: payload.role,
      maxAgents: payload.maxAgents,
      agentName: typeof payload.agentName === "string" ? payload.agentName : "agent_default",
    };
  } catch {
    return null; // missing/expired/bad signature/malformed — all collapse to null
  }
}
