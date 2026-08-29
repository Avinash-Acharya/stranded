import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Web-side wiring for GET /api/team/agent/:name/last-request-debug (apps/agent's
// server.ts) - same proxy shape as the sibling prompt-footprint/route.ts, no
// role gate for the same reason (read-only, any team member can already see
// this agent's own config; the extra detail here is ground-truth composition,
// not new exposure).
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const { name } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/last-request-debug`,
    { headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
