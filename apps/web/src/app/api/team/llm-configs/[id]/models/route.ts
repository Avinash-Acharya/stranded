import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Per-agent model selection: web-side wiring for GET
// /api/team/llm-configs/:id/models (apps/agent's server.ts) - the
// Connections screen's "Change model" flow, which loads the real model
// list for an already-stored credential without ever re-sending the key.
// See ../../route.ts's own comment for why this file didn't exist until
// now. No role gate, matching the agent-side route (any team member can
// view what models a stored key supports).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const { id } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/llm-configs/${encodeURIComponent(id)}/models`,
    { headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
