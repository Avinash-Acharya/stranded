import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { withMcpAuth } from "better-auth/plugins";
import { createAuth } from "@/lib/auth";
import { signAgentToken } from "@/lib/agent-token";
import * as schema from "@/lib/db/schema";

// KB §14 item 6: the actual MCP protocol endpoint Claude Code (or any MCP
// client) connects to. withMcpAuth validates the bearer token against
// better-auth's own OAuth access-token store (auth.ts's mcp plugin) before
// this handler ever runs — no separate token verification needed here.
// OAuthAccessToken only carries userId (it isn't a browser session, so
// there's no activeOrganizationId), so this resolves team membership itself
// the same way every other programmatic-identity path in this codebase
// does, then proxies the request to `agent` over the service binding — same
// pattern as every other api/team/* route, just with a differently-sourced
// identity.
async function handleMcpRequest(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);

  const res = await withMcpAuth(auth, async (req, session) => {
    const db = drizzle(env.DB, { schema });
    // Require exactly one membership, same known-and-accepted scope cut as
    // the Block 10 multi-org gap in mintAgentToken — a session token has no
    // interactive "pick a team" step to fall back on the way the browser
    // /org picker does.
    const memberships = await db
      .select({ organizationId: schema.member.organizationId, role: schema.member.role })
      .from(schema.member)
      .where(eq(schema.member.userId, session.userId))
      .limit(2);
    if (memberships.length !== 1) {
      return Response.json(
        { error: "this account must belong to exactly one team for MCP access" },
        { status: 400 },
      );
    }

    const token = await signAgentToken(
      {
        userId: session.userId,
        teamId: memberships[0].organizationId,
        role: memberships[0].role,
      },
      env,
    );

    const headers = new Headers(req.headers);
    headers.set("Authorization", `Bearer ${token}`);
    const body =
      req.method === "GET" || req.method === "HEAD" || req.method === "DELETE"
        ? undefined
        : await req.arrayBuffer();

    return env.AGENT.fetch("https://agent/mcp", { method: req.method, headers, body });
  })(request);

  // Cross-realm identity mismatch: env.AGENT.fetch()'s Response comes from
  // the agent Worker's own isolate (reached via the service binding), and
  // in local dev that's a genuinely different JS realm from `web`'s Next.js
  // dev server process - Next's route-handler wrapper does an `instanceof
  // Response` check that a cross-realm object fails even though it's
  // structurally identical, surfacing as "Expected a Response object but
  // received '_Response'". Rebuilding via the local realm's Response
  // constructor normalizes it. Confirmed present in local dev; kept
  // unconditionally since it's a correct no-op in production regardless.
  return new Response(res.body, res);
}

export const GET = handleMcpRequest;
export const POST = handleMcpRequest;
export const DELETE = handleMcpRequest;
