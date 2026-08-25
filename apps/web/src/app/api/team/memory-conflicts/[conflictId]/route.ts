import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// KB §13's memory-write-path directive, task 4's resolve side - same shape
// as approvals/[taskId]/route.ts, proxying to apps/agent's own
// /api/team/memory-conflicts/:id (server.ts), which re-derives the
// owner/admin gate from the verified JWT itself. The role check here is
// cheap defense-in-depth only, not the real enforcement point.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ conflictId: string }> },
) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { conflictId } = await params;
  const body = await request.text();
  const res = await env.AGENT.fetch(`https://agent/api/team/memory-conflicts/${conflictId}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}`, "Content-Type": "application/json" },
    body,
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
