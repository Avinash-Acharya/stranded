import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Memory build-out, delete UI task: single-fact delete - same shape as
// memory-conflicts/[conflictId]/route.ts, proxying to apps/agent's own
// DELETE /api/team/memory/:key (server.ts), which re-derives the
// owner/admin gate from the verified JWT itself. The role check here is
// cheap defense-in-depth only, not the real enforcement point.
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { key } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/memory/${encodeURIComponent(key)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
