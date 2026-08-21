import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Task 9 of the onboarding redesign: web-side wiring for the new
// GET /api/team/connections read (apps/agent's server.ts) that backs the
// Connections screen - same proxy shape as every other api/team/* route.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const res = await env.AGENT.fetch("https://agent/api/team/connections", {
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
