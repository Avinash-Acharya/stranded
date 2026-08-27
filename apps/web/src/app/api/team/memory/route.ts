import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const res = await env.AGENT.fetch("https://agent/api/team/memory", {
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}

// Memory build-out, delete UI task: "delete all" - same proxy shape as GET
// above, forwarding to apps/agent's own DELETE /api/team/memory (server.ts),
// which re-derives the owner/admin gate from the verified JWT itself. The
// role check here is cheap defense-in-depth only, same as
// memory-conflicts/[conflictId]/route.ts's POST.
export async function DELETE(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const res = await env.AGENT.fetch("https://agent/api/team/memory", {
    method: "DELETE",
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
