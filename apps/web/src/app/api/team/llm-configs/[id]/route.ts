import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Per-agent model selection: web-side wiring for PATCH/DELETE
// /api/team/llm-configs/:id (apps/agent's server.ts) - the Connections
// screen's "Change model"/"Change key" save and "Remove" actions. See
// ../route.ts's own comment for why this file didn't exist until now.
// Both methods are owner/admin gated as cheap defense-in-depth, matching
// the agent-side route's real enforcement.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { id } = await params;
  const body = await request.text();
  const res = await env.AGENT.fetch(
    `https://agent/api/team/llm-configs/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
      body,
    },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { id } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/llm-configs/${encodeURIComponent(id)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
