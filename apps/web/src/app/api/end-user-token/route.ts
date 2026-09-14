import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintEndUserToken } from "@/lib/end-user-token";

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

  return Response.json({ token: minted.token, agentUrl: env.AGENT_PUBLIC_URL });
}
