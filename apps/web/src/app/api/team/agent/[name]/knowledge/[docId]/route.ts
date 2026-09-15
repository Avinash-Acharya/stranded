import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// DELETE one knowledge document. Same proxy shape as the collection route
// beside it; the owner/admin gate and the vector cleanup both live on the
// agent side, which is the only place that can do either.
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ name: string; docId: string }> },
) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  const { name, docId } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/knowledge/${encodeURIComponent(docId)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${minted.token}` } },
  );
  return Response.json(await res.json(), { status: res.status });
}
