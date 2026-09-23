import { proxyToEndUserApi } from "@/lib/end-user-proxy";

// A customer's "always allow" for one agent (23 Sep 2026). Their own instance,
// scoped by their token on the agent side - see end-user-approval.ts.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!team || !agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, { team, path: "/api/end-user/approval", search: { agent } });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    team?: string;
    agent?: string;
    autoApprove?: unknown;
  };
  if (!body.team || !body.agent || typeof body.autoApprove !== "boolean") {
    return Response.json({ error: "team, agent and autoApprove are all required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, {
    team: body.team,
    path: "/api/end-user/approval",
    search: { agent: body.agent },
    body: { autoApprove: body.autoApprove },
  });
}
