import { proxyToEndUserApi } from "@/lib/end-user-proxy";

// This customer's own recent runs, for one team (end-user dashboard,
// 15 Sep 2026). `agent` is optional - omitted, it spans every agent they use
// from that builder.
//
// CONTENT-FREE BY CONSTRUCTION. These rows come from `run_outcomes`, which
// stores what happened (agent, trigger kind, status, duration, token counts)
// and no turn text at all - not the customer's question, not the agent's
// answer. The builder's Activity feed is the surface that carries text, it is
// scoped to a team rather than to a person, and nothing here reads it.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  if (!team) return Response.json({ error: "team is required" }, { status: 400 });
  return proxyToEndUserApi(request, {
    team,
    path: "/api/end-user/runs",
    search: { agent: url.searchParams.get("agent"), limit: url.searchParams.get("limit") },
  });
}
