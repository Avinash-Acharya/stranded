import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "@/lib/auth";
import { mintEndUserTeamToken } from "@/lib/end-user-token";
import { listEndUserTeams, listEntitlements } from "@/lib/my-agents";

// The per-customer dashboard's home read (pivot doc §1/§3, 15 Sep 2026):
// every agent this person uses, across every builder they use one from.
//
// TWO WORKERS, BECAUSE THE ANSWER LIVES IN TWO PLACES AND NEITHER MAY READ THE
// OTHER'S. Which teams this person is a customer of is D1 (`end_user`, here);
// which agents each of those teams actually has is Durable Object SQLite on
// the agent Worker (`team_agents`), which `web` never reads. So this fans out
// one call per team over the service binding - not one per agent, which is
// exactly what `/api/end-user/overview` exists to avoid.
//
// A TEAM'S FAILURE STAYS ON THAT TEAM'S ROW. One builder's Durable Object
// being unreachable must not blank the whole dashboard - this is the page
// somebody opens when something is already wrong, the same reasoning
// `/api/platform/teams` applies to its own fan-out. A failed team comes back
// with `error` set and no agents, and the page renders it as such.
//
// Bounded by how many builders one person buys from, which is small for a long
// time yet. If it ever is not, the answer is a cap and a "show more" here, not
// a copy of another Worker's registry in D1.

type AgentRow = {
  name: string;
  displayName: string;
  purpose: string | null;
  category: string | null;
  description: string | null;
  pricingNote: string | null;
  suspended: boolean;
  /** Whether this operator offers this agent over MCP - see MyAgent. */
  mcpEnabled: boolean;
  /** Whether this agent charges, and whether this operator lets customers
   *  arm their own schedules on it. Both are the operator's declarations,
   *  both come straight off the agent Worker's registry, and both are here
   *  so the dashboard can decide what to OFFER - see MyAgent for why neither
   *  is ever treated as a permission. */
  metered: boolean;
  schedulesEnabled: boolean;
  /** Whether this operator lets customers attach an image on this agent.
   *  Same posture as the two above: a display hint, re-checked agent-side on
   *  every turn (`stripEndUserMedia`), never a permission. */
  uploadsEnabled: boolean;
  /** Whether this operator offers a Slack install to their customers on this
   *  agent. Optional because an agent Worker deployed before 22 Sep 2026
   *  answers without the field at all, and an absent grant must read as "not
   *  offered" rather than as `undefined` reaching a `?` check somewhere. */
  installEnabled?: boolean;
  /** Whether this operator lets customers arm their own webhook on this
   *  agent. Optional for the same reason `installEnabled` is: an agent
   *  Worker deployed before 22 Sep 2026 answers without the field. */
  webhooksEnabled?: boolean;
  runCount: number;
  errorCount: number;
  lastRunAt: string | null;
};

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  const teams = await listEndUserTeams(env.DB, session.user.id);
  if (teams.length === 0) return Response.json({ teams: [] });

  // Entitlements for every team at once rather than per team: one indexed
  // read, and the map is keyed `<endUserId>/<agentName>` so a row can only
  // ever be matched to the person it belongs to.
  const entitlements = await listEntitlements(
    env.DB,
    teams.map((t) => t.endUserId),
  );

  const results = await Promise.all(
    teams.map(async (team) => {
      const base = { slug: team.slug, name: team.name, since: team.since.toISOString() };
      try {
        const minted = await mintEndUserTeamToken(env, request.headers, { teamSlug: team.slug });
        if (!minted.ok) return { ...base, agents: [], error: minted.error };
        const res = await env.AGENT.fetch("https://agent/api/end-user/overview", {
          headers: { Authorization: `Bearer ${minted.token}` },
        });
        const body = (await res.json().catch(() => ({}))) as {
          agents?: AgentRow[];
          error?: string;
        };
        if (!res.ok) {
          return { ...base, agents: [], error: body.error ?? "Could not reach this agent." };
        }
        return {
          ...base,
          agents: (body.agents ?? []).map((agent) => {
            const entitlement = entitlements.get(`${team.endUserId}/${agent.name}`);
            return {
              ...agent,
              // Normalised here rather than at four call sites: an older
              // agent Worker answers without the field, and "not offered" is
              // the only safe reading of its absence.
              installEnabled: agent.installEnabled === true,
              webhooksEnabled: agent.webhooksEnabled === true,
              // Reported, and nothing is enforced on it anywhere yet - see
              // listEntitlements. The dashboard says so in those words rather
              // than drawing a badge that implies a subscription exists.
              entitlement: entitlement?.status ?? "none",
            };
          }),
          error: null,
        };
      } catch (error) {
        return {
          ...base,
          agents: [],
          error: error instanceof Error ? error.message : "Could not reach this agent.",
        };
      }
    }),
  );

  // An operator whose agents this person never opened is not one of theirs.
  return Response.json({ teams: results.filter((t) => t.error || t.agents.length > 0) });
}
