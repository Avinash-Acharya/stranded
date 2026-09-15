import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintEndUserToken } from "@/lib/end-user-token";

// Duplicated from apps/agent's END_USER_AVAILABILITY_PATH rather than
// imported - the two Workers are separate builds with separate tsconfigs
// and nothing in this app has ever imported from that one (the existing
// cross-app references are all comments). Same trade free-pro.ts already
// makes for PLAN_LIMITS. If this string moves, the symptom is this route
// 404ing every connection, which the page surfaces verbatim.
const END_USER_AVAILABILITY_PATH = "/api/end-user/availability";

// End-user auth's mint route (pivot doc §8, 14 Sep 2026) - the public
// /<team>/<agent> chat page's counterpart to /api/agent-token, minus that
// route's ?verify=1 debug branch (not needed on a public surface). Same
// direct-browser-to-agent shape as the builder path (KB §14a): this mints
// the token, the browser opens the WebSocket itself.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!team || !agent) {
    return Response.json({ error: "team and agent query params are both required" }, { status: 400 });
  }

  // Edge, best-effort noise-shedding only (wrangler.jsonc's own comment) -
  // keyed on IP since this route has no team/agent relationship to key on
  // until after the D1 write below, unlike apps/agent's per-team limiters.
  const callerIp = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const edgeLimited = await env.PUBLIC_CHAT_TOKEN_LIMITER.limit({ key: callerIp });
  if (!edgeLimited.success) {
    return Response.json({ error: "Too many requests - try again shortly." }, { status: 429 });
  }

  const minted = await mintEndUserToken(env, request.headers, { teamSlug: team, agentName: agent });
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  // Confirm the agent still exists before handing back a token (14 Sep 2026,
  // live-caught). The browser cannot read the status of a failed WebSocket
  // upgrade, so a deleted agent used to surface as an endless
  // "connecting… reconnecting…" cycle on the chat page rather than as an
  // answer. Asked here, server-side, so the page gets a real 404 it can
  // render once and stop retrying. One extra subrequest per connection, not
  // per message.
  const probe = await env.AGENT.fetch(`https://agent${END_USER_AVAILABILITY_PATH}`, {
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  if (!probe.ok) {
    const body = (await probe.json().catch(() => ({}))) as { error?: string };
    return Response.json(
      { error: body.error ?? "This agent is no longer available.", unavailable: true },
      { status: probe.status },
    );
  }

  // The probe also carries what the agent is CALLED and what it is FOR, both
  // already on the registry row it had to read anyway. Passed through so the
  // public page can put a name and a sentence in front of a visitor instead of
  // an internal agent id - see that page for why it had neither.
  const info = (await probe.json().catch(() => ({}))) as {
    displayName?: string;
    purpose?: string | null;
  };

  return Response.json({
    token: minted.token,
    agentUrl: env.AGENT_PUBLIC_URL,
    displayName: info.displayName ?? agent,
    purpose: info.purpose ?? null,
  });
}
