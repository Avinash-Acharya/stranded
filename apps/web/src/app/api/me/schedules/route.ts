import { proxyToEndUserApi } from "@/lib/end-user-proxy";

// This customer's own schedules on one agent (15 Sep 2026).
//
// GET returns their schedules AND whether they are allowed to have any -
// together, because the page cannot render either half without the other: a
// list with no permission is a form that will be refused on save, and a
// permission with no list is an empty page that may or may not be empty.
//
// POST replaces the whole set. Wholesale rather than per-row for the same
// reason the builder's own config PATCH is: the form shows every schedule at
// once, so a save carries the form's whole state and "deleted" needs no
// separate verb.
//
// NOTHING HERE DECIDES ANYTHING. The permission (`end_user_schedules`, a grant
// only the builder can write), the cap, the schedule grammar and the
// revocation check all live on the agent Worker - see `end-user-schedules.ts`
// and `replaceEndUserTasks`. This route mints a team-scoped end-user token and
// forwards, exactly as every other `/api/me/*` proxy does, so a team-scoped
// token never reaches a browser.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!team || !agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, {
    team,
    path: "/api/end-user/schedules",
    search: { agent },
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    team?: string;
    agent?: string;
    tasks?: unknown;
  };
  if (!body.team || !body.agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  // An absent `tasks` is refused rather than treated as an empty array: the
  // write replaces everything, so a malformed body that defaulted to `[]`
  // would silently delete every schedule the person had.
  if (!Array.isArray(body.tasks)) {
    return Response.json({ error: "tasks[] is required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, {
    team: body.team,
    path: "/api/end-user/schedules",
    body: { agent: body.agent, tasks: body.tasks },
  });
}
