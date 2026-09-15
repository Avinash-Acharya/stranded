import { getCloudflareContext } from "@opennextjs/cloudflare";
import { withMcpAuth } from "better-auth/plugins";
import { createAuth } from "@/lib/auth";
import { signEndUserToken } from "@/lib/end-user-token";
import { findEndUserTeamBySlug, listEndUserTeams } from "@/lib/my-agents";
import { endUserMcpUrl } from "@/lib/mcp-end-user";
import { resolveTeamIdBySlug } from "@/lib/team-lookup";
import { capture as captureAnalytics } from "@/lib/analytics";

// The customer side of inbound MCP (end-user dashboard, 15 Sep 2026) - a
// sibling of `mcp-handler.ts`, not a branch inside it.
//
// The two are the same five steps: `withMcpAuth` validates the bearer token
// against better-auth's own OAuth access-token store, this resolves which
// team the connection acts as, mints a short-lived capability token, and
// proxies to the agent Worker over the service binding. What differs is every
// noun in the middle. The builder handler resolves a MEMBERSHIP and mints a
// builder token carrying a role; this resolves an `end_user` ROW and mints an
// end-user token carrying an opaque per-organization id and no role at all -
// because there is no role a customer could hold in a team they are not in.
//
// Kept separate rather than parameterised for the same reason the two MCP
// servers on the agent side are separate files: the shared version's next edit
// is one line away from advertising a team's shared memory to its customers.
export function handleEndUserMcpRequest(requestedSlug: string) {
  return async function handle(request: Request): Promise<Response> {
    const { env } = await getCloudflareContext({ async: true });
    const auth = createAuth(env);

    const res = await withMcpAuth(auth, async (req, session) => {
      // Creates nothing. `findEndUserTeamBySlug` refuses a team this person
      // has never used, which is what stops "connect your coding agent" from
      // being a way to mint a live token for any slug in the product - and is
      // also the honest answer, since there is nothing to talk to in a team
      // whose agents you have never opened.
      const team = await findEndUserTeamBySlug(env.DB, {
        userId: session.userId,
        slug: requestedSlug,
      });
      if (!team) {
        // The failure that is otherwise invisible: a client stuck here never
        // reaches the agent Worker, emits no `$mcp_initialize` and no tool
        // call, and shows up in analytics as an absence of traffic -
        // indistinguishable from somebody who never tried. Same canonical
        // event the builder handler emits for its own version of this.
        await captureAnalytics(env, "stranded-web", {
          event: "$mcp_auth_failed",
          distinctId: session.userId,
          properties: {
            $mcp_auth_method: "oauth",
            $mcp_auth_failure_reason: "no_end_user_relationship",
            $mcp_server_name: "stranded-agents",
          },
        });
        // An MCP client prints this string verbatim in a terminal, so it is
        // the entire support experience. It lists this person's OWN teams,
        // which discloses nothing they cannot already read on their dashboard,
        // and never says whether the requested slug exists.
        const mine = await listEndUserTeams(env.DB, session.userId);
        const suffix = mine.length
          ? `\n\nAgents you use:\n${mine
              .map((t) => `  ${endUserMcpUrl(env.BETTER_AUTH_URL, t.slug)}   (${t.name})`)
              .join("\n")}`
          : `\n\nYou are not using any agents yet. Find one at ${env.BETTER_AUTH_URL}/directory.`;
        return Response.json(
          { error: `No agents from "${requestedSlug}" on this account.${suffix}` },
          { status: 404 },
        );
      }

      const resolved = await resolveTeamIdBySlug(env.DB, team.slug);
      if (!resolved) {
        return Response.json({ error: `No team "${requestedSlug}"` }, { status: 404 });
      }

      const token = await signEndUserToken(
        {
          endUserId: team.endUserId,
          teamId: resolved.teamId,
          // No single agent: this connection reaches every agent in the team
          // and each tool call names its own target, validated there against
          // the real registry. See mintEndUserTeamToken for why the claim is
          // present but empty rather than a default anything can fall back to.
          agentName: "",
          teamSlug: team.slug,
        },
        env,
      );

      const headers = new Headers(req.headers);
      headers.set("Authorization", `Bearer ${token}`);
      const body =
        req.method === "GET" || req.method === "HEAD" || req.method === "DELETE"
          ? undefined
          : await req.arrayBuffer();

      return env.AGENT.fetch("https://agent/mcp/u", { method: req.method, headers, body });
    })(request);

    // Cross-realm identity mismatch - see mcp-handler.ts's own note for the
    // full explanation. A correct no-op in production.
    return new Response(res.body, res);
  };
}
