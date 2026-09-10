import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import { desc, eq } from "drizzle-orm";
import { withMcpAuth } from "better-auth/plugins";
import { createAuth } from "@/lib/auth";
import { signAgentToken } from "@/lib/agent-token";
import { selectMcpTeam } from "@/lib/mcp-team";
import { capture as captureAnalytics } from "@/lib/analytics";
import * as schema from "@/lib/db/schema";

// KB §14 item 6: the actual MCP protocol endpoint Claude Code (or any MCP
// client) connects to. withMcpAuth validates the bearer token against
// better-auth's own OAuth access-token store (auth.ts's mcp plugin) before
// this handler ever runs - no separate token verification needed here.
// OAuthAccessToken only carries userId (it isn't a browser session, so
// there's no activeOrganizationId), so this resolves team membership itself
// the same way every other programmatic-identity path in this codebase
// does, then proxies the request to `agent` over the service binding - same
// pattern as every other api/team/* route, just with a differently-sourced
// identity.
//
// Lives in lib/ rather than in the route file because there are two routes
// now - /api/mcp and /api/mcp/t/{slug} (see mcp-team.ts for why) - and the
// difference between them is one argument, not a second copy of the proxy.
export function handleMcpRequest(requestedSlug?: string) {
  return async function handle(request: Request): Promise<Response> {
    const { env } = await getCloudflareContext({ async: true });
    const auth = createAuth(env);

    const res = await withMcpAuth(auth, async (req, session) => {
      const db = drizzle(env.DB, { schema });
      // Joined rather than selected from `member` alone: the slug is what
      // the URL names a team by, and it lives on `organization`. No limit -
      // a person is in a handful of teams, and the ambiguity error has to
      // list all of them to be useful.
      const memberships = await db
        .select({
          organizationId: schema.member.organizationId,
          role: schema.member.role,
          slug: schema.organization.slug,
        })
        .from(schema.member)
        .innerJoin(schema.organization, eq(schema.organization.id, schema.member.organizationId))
        .where(eq(schema.member.userId, session.userId));

      const selection = selectMcpTeam({
        requestedSlug,
        memberships,
        // An OAuth access token is not a browser session and carries no
        // active organization of its own; read the user's most recent
        // session only as the tiebreak selectMcpTeam documents.
        activeOrganizationId: await activeOrganizationFor(db, session.userId),
        baseUrl: env.BETTER_AUTH_URL,
      });
      if (!selection.ok) {
        // PostHog's canonical "refused before a session was established"
        // event. This is the failure that is otherwise invisible: a client
        // stuck here never reaches the agent Worker, so it emits no
        // `$mcp_initialize` and no tool call, and the whole connection shows
        // up in analytics as an *absence* of traffic - indistinguishable
        // from a team that simply never tried. The two real cases behind it
        // are "you are in no team" and "you are in several, name one", and
        // both are fixable by a person who knows it is happening.
        //
        // `$mcp_auth_failure_reason` carries the status, never the error
        // text: that text lists the caller's own team slugs.
        await captureAnalytics(env, "stranded-web", {
          event: "$mcp_auth_failed",
          distinctId: session.userId,
          properties: {
            $mcp_auth_method: "oauth",
            $mcp_auth_failure_reason:
              selection.status === 403 ? "no_team_membership" : "team_ambiguous_or_unknown",
            $mcp_server_name: "stranded",
            requestedTeamSlug: requestedSlug ? "yes" : "no",
          },
        });
        return Response.json({ error: selection.error }, { status: selection.status });
      }

      const token = await signAgentToken(
        {
          userId: session.userId,
          teamId: selection.teamId,
          role: selection.role,
          // The one mint site that carries it - see signAgentToken. This is
          // the slug the caller connected under (or the one resolved for
          // them at the unqualified endpoint), so the tools the model reads
          // can name the team they act on.
          teamSlug: selection.slug,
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
  };
}

/** Best-effort: the team the user last chose in the browser. Only ever used
 *  to disambiguate the unqualified /api/mcp endpoint for someone in several
 *  teams, and only among teams they are already in - so a stale or missing
 *  row costs them the ambiguity error, never the wrong team. */
async function activeOrganizationFor(
  db: ReturnType<typeof drizzle<typeof schema>>,
  userId: string,
): Promise<string | null> {
  const rows = await db
    .select({ activeOrganizationId: schema.session.activeOrganizationId })
    .from(schema.session)
    .where(eq(schema.session.userId, userId))
    .orderBy(desc(schema.session.updatedAt))
    .limit(1);
  return rows[0]?.activeOrganizationId ?? null;
}
