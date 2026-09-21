import { proxyToEndUserApi } from "@/lib/end-user-proxy";

// This customer's own Slack workspace for one agent (21 Sep 2026).
//
// The operator registers their own Slack app on the agent's Triggers tab and
// decides whether customers may install it; this is the customer end of that.
// GET says whether it is offered at all and, when it is, hands back a
// short-lived consent URL. POST disconnects, or resumes after a cap trip.
//
// THERE IS NO "CONNECT" VERB, deliberately. Connecting is a redirect to
// slack.com carrying a signed state, and that URL is minted on the read above
// rather than by a write here - so nothing can start a consent flow the person
// did not click, and a POST can never be the thing that creates one.
//
// "resume" is here because the hourly cap switches an install off and the
// builder cannot reach a customer's instance to switch it back on. Without it
// one busy hour in a customer's workspace would silence the agent there for
// good.
//
// Every permission decision lives on the agent Worker: whether the operator
// granted customer installs, whose instance the install lands on, and whether
// the grant still holds when the browser comes back from Slack. Nothing here
// decides any of it - this route mints and forwards, exactly as its siblings
// do.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!team || !agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, {
    team,
    path: "/api/end-user/connections/slack",
    search: { agent },
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    team?: string;
    agent?: string;
    action?: string;
  };
  if (!body.team || !body.agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  if (body.action !== "disconnect" && body.action !== "resume") {
    return Response.json({ error: 'action must be "disconnect" or "resume"' }, { status: 400 });
  }
  return proxyToEndUserApi(request, {
    team: body.team,
    path: "/api/end-user/connections/slack",
    body: { agent: body.agent, action: body.action },
  });
}
