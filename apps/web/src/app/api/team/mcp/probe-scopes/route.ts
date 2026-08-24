import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Bucket B for custom servers, progressive-form correction (Aug 2026):
// web-side wiring for POST /api/team/mcp/probe-scopes (apps/agent's
// server.ts) - same proxy shape as ../custom/route.ts, read-only.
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
  const res = await env.AGENT.fetch("https://agent/api/team/mcp/probe-scopes", {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
    body,
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
