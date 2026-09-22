import { proxyToEndUserApi } from "@/lib/end-user-proxy";

// This customer's own inbound webhook on one agent (22 Sep 2026).
//
// GET returns the hook AND whether they are allowed to have one - together,
// for the same reason `/api/me/schedules` does it: a URL with no permission
// is an address that will be refused on delivery, and a permission with no
// URL is a page that cannot say anything useful.
//
// POST carries one of three verbs. `rotate` mints the secret (and the hook
// row, first time), `enable` arms it and resets the breaker, `disable` stops
// it. Three verbs on one route rather than three routes because they are one
// control on one card, and the answer to all three is the same object.
//
// NOTHING HERE DECIDES ANYTHING. The grant (`end_user_webhooks`, writable
// only by the builder), the route token, the secret, the hourly window and
// the team ceiling all live on the agent Worker - see `endUserWebhook` and
// `handleWebhook`. This route mints a team-scoped end-user token and
// forwards, exactly as every other `/api/me/*` proxy does, so a team-scoped
// token never reaches a browser.

const ACTIONS = ["rotate", "enable", "disable"];

export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!team || !agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, {
    team,
    path: "/api/end-user/webhook",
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
  // Refused rather than defaulted. Either default is wrong here: falling back
  // to `read` would make a failed button look like it worked, and falling
  // back to anything else would let a malformed body arm or disarm a hook
  // nobody asked it to.
  if (!body.action || !ACTIONS.includes(body.action)) {
    return Response.json({ error: "unknown action" }, { status: 400 });
  }
  return proxyToEndUserApi(request, {
    team: body.team,
    path: "/api/end-user/webhook",
    body: { agent: body.agent, action: body.action },
  });
}
