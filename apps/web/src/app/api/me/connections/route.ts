import { proxyToEndUserApi } from "@/lib/end-user-proxy";

// This customer's connected accounts for one agent, and the ones they still
// have to connect (end-user dashboard, 15 Sep 2026).
//
// GET reads; POST is connect/disconnect, distinguished by an `action` field
// rather than by two routes - they take the same three inputs, differ by one
// verb, and both are refused by the same gate on the agent side
// (`endUserMayConnect`), so splitting them would be two files that must not
// drift rather than one that cannot.
//
// The whole permission model lives on the agent Worker (see
// `end-user-connections.ts`): a customer may only ever connect an OAuth vendor
// the BUILDER already enabled on the definition, and never a token-auth one,
// whose credential is the operator's single pasted key. Nothing here decides
// any of that - this route mints and forwards, exactly as every `/api/team/*`
// proxy does.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!team || !agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, {
    team,
    path: "/api/end-user/connections",
    search: { agent },
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    team?: string;
    agent?: string;
    id?: string;
    action?: string;
  };
  if (!body.team || !body.agent || !body.id) {
    return Response.json({ error: "team, agent and id are all required" }, { status: 400 });
  }
  // An unknown verb is refused here rather than defaulting to either one.
  // Defaulting to connect would make a typo start an OAuth flow; defaulting to
  // disconnect would make one throw away a working grant.
  if (body.action !== "connect" && body.action !== "disconnect") {
    return Response.json({ error: 'action must be "connect" or "disconnect"' }, { status: 400 });
  }
  return proxyToEndUserApi(request, {
    team: body.team,
    path: `/api/end-user/connections/${body.action}`,
    body: { agent: body.agent, id: body.id },
  });
}
