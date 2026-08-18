import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

export async function POST(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  // Cheap defense-in-depth only - the agent-side route re-derives role from
  // the verified JWT itself, which is the real enforcement point.
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { taskId } = await params;
  const body = await request.text();
  const res = await env.AGENT.fetch(`https://agent/api/team/approvals/${taskId}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}`, "Content-Type": "application/json" },
    body,
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
