import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintEndUserTeamToken } from "@/lib/end-user-token";

/**
 * The per-customer dashboard's proxy into the agent Worker (15 Sep 2026).
 *
 * SAME SHAPE AS EVERY `/api/team/*` ROUTE, ONE AXIS OVER. A builder's browser
 * never holds a capability token either: it sends its better-auth session
 * cookie to a `web` route, that route resolves the session, mints a short-
 * lived token and forwards over the service binding. This does exactly that
 * for the customer side - resolve the session, mint an END-user token for a
 * team this person already uses, forward.
 *
 * WHY A PROXY AND NOT THE DIRECT-TO-AGENT PATTERN THE CHAT PAGE USES. The
 * public chat page really does hand the browser a token and open the WebSocket
 * itself, because a WebSocket cannot be proxied usefully through a Next.js
 * route and the token is scoped to exactly one agent for five minutes. A
 * dashboard token is scoped to a whole TEAM, which is a broader thing to put
 * in a browser for no benefit - these are ordinary request/response reads, so
 * the token never leaves the server at all.
 *
 * THE TENANT BOUNDARY IS THE MINT, NOT THIS FUNCTION. `mintEndUserTeamToken`
 * refuses a team this person has no `end_user` row in, and the `endUserId` it
 * signs comes from that row - so every route below can only ever address the
 * caller's own instances, and no parameter this file forwards can change that.
 */
export async function proxyToEndUserApi(
  request: Request,
  params: {
    /** The `<team>` slug from the route - which builder's agents this is about. */
    team: string;
    /** The agent Worker path, e.g. `/api/end-user/overview`. */
    path: string;
    /** Query params to append. `agent` goes here rather than in the path so
     *  the agent Worker validates it against the real registry itself. */
    search?: Record<string, string | null | undefined>;
    /** Forwarded verbatim for a write. */
    body?: unknown;
  },
): Promise<Response> {
  const { env, ctx } = await getCloudflareContext({ async: true });
  const minted = await mintEndUserTeamToken(env, request.headers, { teamSlug: params.team });
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const url = new URL(`https://agent${params.path}`);
  for (const [key, value] of Object.entries(params.search ?? {})) {
    if (value !== null && value !== undefined && value !== "") url.searchParams.set(key, value);
  }

  const res = await env.AGENT.fetch(url.toString(), {
    method: params.body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${minted.token}`,
      ...(params.body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(params.body === undefined ? {} : { body: JSON.stringify(params.body) }),
  });

  // WHERE AUTOMATIC RECHARGE ACTUALLY FIRES (21 Sep 2026).
  //
  // The check has to run somewhere proportional to USAGE, and this is the
  // best such place `web` has: a customer of this builder is using their
  // agents right now, which is exactly the condition under which a balance
  // runs down. The builder's own billing page runs it too, but a builder who
  // is not looking is precisely the one this feature is for.
  //
  // AFTER THE RESPONSE, NEVER IN FRONT OF IT. `waitUntil` keeps the customer's
  // read at the speed it was; a payment call on the critical path of somebody
  // else's dashboard would be the wrong trade in every direction.
  //
  // COSTS ONE INDEXED READ for a team that has armed nothing, which is every
  // team until they say otherwise - `maybeAutoTopUp` returns on the primary
  // key lookup before it reads a wallet or a meter.
  ctx.waitUntil(
    import("@/lib/auto-topup")
      .then((m) => m.maybeAutoTopUp(env, minted.teamId))
      .catch(() => null),
  );

  // Cross-realm identity mismatch, same as mcp-handler.ts's own note: the
  // service binding's Response comes from the agent Worker's isolate, which in
  // local dev is a different JS realm from Next's dev server, and Next's route
  // wrapper does an `instanceof Response` check that a structurally identical
  // cross-realm object fails ("Expected a Response object but received
  // '_Response'"). Rebuilding through this realm's constructor normalises it,
  // and is a correct no-op in production.
  return new Response(res.body, { status: res.status, headers: res.headers });
}
