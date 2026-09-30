import { proxyToEndUserApi } from "@/lib/end-user-proxy";

// THE CUSTOMER'S FILES WITH ONE AGENT (30 Sep 2026) - what the agent wrote
// into their copy's storage, and how full it is. Delete is a POST so no link
// or prefetch can remove a file. Nothing is decided here: the agent Worker
// reads and deletes only in the caller's own instance.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!team || !agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, { team, path: "/api/end-user/files", search: { agent } });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { team?: string; agent?: string; path?: string };
  if (!body.team || !body.agent || typeof body.path !== "string") {
    return Response.json({ error: "team, agent and path are all required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, {
    team: body.team,
    path: "/api/end-user/files/delete",
    search: { agent: body.agent },
    body: { path: body.path },
  });
}
