import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken, AGENT_TOKEN_TTL_SECONDS } from "@/lib/agent-token";

// KB §14a.2: the browser opens its chat WebSocket directly against `agent`,
// carrying a short-lived capability token minted here. 5 minutes is enough
// slack for retries/clock skew while keeping the blast radius small if a
// token leaks via the WebSocket URL's query string (its one query-string
// use case — see apps/agent/src/server.ts's resolveIdentity()).
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const url = new URL(request.url);
  // Open decision #19: `/chat?agent=<name>` passes the requested agent
  // straight through as the token's `agentName` claim - not validated here
  // (this route has no cheap way to read the agent Worker's team_agents
  // registry, and doesn't need to: apps/agent's server.ts is the real
  // enforcement point, same "agent-side route re-derives ... the real
  // enforcement point" pattern as every other api/team/* proxy route).
  const minted = await mintAgentToken(env, request.headers, url.searchParams.get("agent") ?? undefined);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  return Response.json({
    token: minted.token,
    expiresIn: AGENT_TOKEN_TTL_SECONDS,
    agentUrl: env.AGENT_PUBLIC_URL,
  });
}
