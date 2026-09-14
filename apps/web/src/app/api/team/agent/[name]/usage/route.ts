import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Build order item 4's usage read endpoint - the analytics panel's data
// source. Same proxy shape as every other api/team/* route (config/route.ts
// is the direct template): mint a capability token, forward verbatim,
// return the agent Worker's status/body as-is. No role gate - the agent
// side's own route has none either, matching config's GET side (any team
// member can view).
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const { name } = await params;
  const url = new URL(request.url);
  const forwardUrl = new URL(`https://agent/api/team/agent/${encodeURIComponent(name)}/usage`);
  const days = url.searchParams.get("days");
  const endUserId = url.searchParams.get("endUserId");
  if (days) forwardUrl.searchParams.set("days", days);
  if (endUserId) forwardUrl.searchParams.set("endUserId", endUserId);

  const res = await env.AGENT.fetch(forwardUrl.toString(), {
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
