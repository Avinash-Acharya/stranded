import { jwtVerify } from "jose";

// Must match apps/web's agent-token.ts. Literals rather than a shared import:
// the two Workers deliberately share no code (same rule as
// PRIMARY_AGENT_NAME), so a change to either string is a change to both files
// in one deploy.
const EXPECTED_ISSUER = "stranded-web";
const EXPECTED_AUDIENCE = "stranded-agent";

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
  // Which team this connection is for, in the spelling a human recognises -
  // the `{team}` segment of the MCP endpoint they connected to
  // (`/api/mcp/t/{slug}`). Carried as a signed claim for the same reason
  // maxAgents is: this Worker never reads D1, and TeamDO holds no record of
  // its own team's name. `teamId` is already here and cannot do this job -
  // it is an opaque organization id, which tells a model nothing.
  //
  // NULL for every token that does not carry it, which is most of them: only
  // the inbound-MCP mint sets it (apps/web's mcp-handler.ts), because that
  // is the only surface where two connections are otherwise indistinguishable
  // from each other. Anything reading this must degrade to saying nothing
  // rather than to a placeholder - a wrong team name is worse than no team
  // name, and this claim is a display hint, never an authorisation input.
  // The DO name still derives from `teamId` and only from `teamId`.
  teamSlug: string | null;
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
 * "Specifically" is now enforced rather than merely described (9 Sep 2026).
 * The query-param branch used to be taken on *any* request, so every route on
 * this Worker accepted a capability token in its URL — and a token in a query
 * string is a token in an access log, a proxy log and a browser history, which
 * is exactly the exposure the Authorization header exists to avoid. It is only
 * read now when the request really is a WebSocket upgrade, which is the only
 * case that cannot use a header. Five-minute TTL bounded the damage; it did
 * not make the logging fine.
 *
 * Pulled into its own module (Block 10) so it's unit-testable without a
 * Workers runtime — it only ever touches a `Request` and the token secret,
 * no DO/Workers-only API.
 */
export async function resolveIdentity(
  request: Request,
  env: { AGENT_TOKEN_SECRET: string },
): Promise<Identity | null> {
  const header = request.headers.get("Authorization");
  // Case-insensitive per RFC 9110 — `Upgrade: WebSocket` is what some clients
  // send, and treating it as a non-upgrade would break their chat rather than
  // fail closed on anything.
  const isWebSocketUpgrade =
    request.headers.get("Upgrade")?.toLowerCase() === "websocket";
  const token = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : isWebSocketUpgrade
      ? new URL(request.url).searchParams.get("token")
      : null;
  if (!token) return null;

  try {
    const secret = new TextEncoder().encode(env.AGENT_TOKEN_SECRET);
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });

    // Checked leniently on purpose, and this is a deliberate two-phase
    // rollout rather than a weak check left half-done (9 Sep 2026).
    //
    // `deploy.mjs` ships agent before web, so for the length of one deploy
    // this Worker is new while the tokens reaching it are still the old
    // ones. Requiring these claims outright would 401 every request in that
    // window - a self-inflicted outage to close a low-severity gap. So a
    // token *without* them is accepted (old mint, mid-deploy) and a token
    // with the *wrong* ones is refused (a token minted for something else,
    // which is the case worth catching).
    //
    // Phase two, once no token predating 9 Sep 2026 can still be alive - the
    // TTL is five minutes, so that is five minutes after web deploys, not a
    // migration: pass `{ issuer: EXPECTED_ISSUER, audience: EXPECTED_AUDIENCE }`
    // to jwtVerify above and delete this block.
    if (payload.iss !== undefined && payload.iss !== EXPECTED_ISSUER) return null;
    const aud = payload.aud;
    if (aud !== undefined) {
      const matches = Array.isArray(aud)
        ? aud.includes(EXPECTED_AUDIENCE)
        : aud === EXPECTED_AUDIENCE;
      if (!matches) return null;
    }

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
      // Absent is normal, not a mint from before this claim existed to be
      // grown out of - see the field's comment. Not validated beyond "is a
      // string": it is never used to address a Durable Object, only to
      // describe one to a model.
      teamSlug: typeof payload.teamSlug === "string" ? payload.teamSlug : null,
    };
  } catch {
    return null; // missing/expired/bad signature/malformed — all collapse to null
  }
}
