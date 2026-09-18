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

// WAS IT ANY GOOD? A customer's verdict on one of their own runs (18 Sep
// 2026) - 1, -1, or null to take it back.
//
// A THUMB, NOT A COMMENT BOX, and that is a privacy decision rather than a
// design one. Free text here would put a customer's own words into a
// team-scoped table, which is exactly what `activity_log` had to be emptied
// of, and it would break the same promise on /privacy the same way. What
// reaches the builder is an aggregate over their whole agent; a thumb beside
// one person's run is still which-person-did-what once an agent has two
// customers.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    team?: string;
    runId?: string;
    rating?: number | null;
  };
  if (!body.team) return Response.json({ error: "team is required" }, { status: 400 });
  if (!body.runId) return Response.json({ error: "runId is required" }, { status: 400 });
  return proxyToEndUserApi(request, {
    team: body.team,
    path: "/api/end-user/runs",
    body: { runId: body.runId, rating: body.rating ?? null },
  });
}
