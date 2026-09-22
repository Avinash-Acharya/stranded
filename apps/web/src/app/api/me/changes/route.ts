import { proxyToEndUserApi } from "@/lib/end-user-proxy";

// WHAT THE OPERATOR CHANGED, FOR THE CUSTOMER WHOSE ACCOUNTS IT TOUCHES
// (22 Sep 2026). See apps/agent/src/definition-changes.ts for why this is a
// security control rather than a changelog.
//
// A PROXY AND NOTHING ELSE, like every other `/api/me/*` route. The notices
// live on the caller's own instance Durable Object, written there as it picks
// up the new config; this route mints an end-user token for the team and
// forwards. Nothing here can name a customer, so nothing here can read
// somebody else's notices.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!team || !agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, { team, path: "/api/end-user/changes", search: { agent } });
}

/** Dismissal. `throughId` rather than "mark all read", so a notice that lands
 *  while the strip is on screen is not dismissed by a click aimed at the one
 *  before it. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    team?: string;
    agent?: string;
    throughId?: number;
  };
  if (!body.team || !body.agent || typeof body.throughId !== "number") {
    return Response.json(
      { error: "team, agent and throughId are all required" },
      { status: 400 },
    );
  }
  return proxyToEndUserApi(request, {
    team: body.team,
    path: "/api/end-user/changes/seen",
    search: { agent: body.agent },
    body: { throughId: body.throughId },
  });
}
