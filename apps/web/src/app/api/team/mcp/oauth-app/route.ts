import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Bucket B (KB §8.2, mcp-servers.ts's `secretSource: "team"`): web-side
// wiring for POST /api/team/mcp/oauth-app (apps/agent's server.ts) - same
// proxy shape as ../custom/route.ts, just naming the paste-your-own-OAuth-app
// route.
export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const body = await request.text();
  const res = await env.AGENT.fetch("https://agent/api/team/mcp/oauth-app", {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
    body,
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
