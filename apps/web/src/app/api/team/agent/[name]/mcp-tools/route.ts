import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Web-side wiring for PATCH /api/team/agent/:name/mcp-tools (apps/agent's
// server.ts) - the "Prompt footprint" panel's per-tool toggle. Same proxy
// shape as the sibling config/route.ts PATCH: owner/admin gate here is
// cheap defense-in-depth only, the agent-side route re-derives role from
// the verified JWT itself.
export async function PATCH(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { name } = await params;
  const body = await request.text();
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/mcp-tools`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
      body,
    },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
