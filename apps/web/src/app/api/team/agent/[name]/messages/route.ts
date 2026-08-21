import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// "Clear chat history" (chat page toolbar) - same proxy shape as every
// other api/team/* route (mint a capability token, forward verbatim, return
// the agent Worker's status/body as-is). Owner/admin role check here is
// cheap defense-in-depth only, same caveat as [name]/route.ts's DELETE -
// the agent-side route re-derives role from the verified JWT itself, which
// is the real enforcement point.
export async function DELETE(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { name } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/messages`,
    { method: "DELETE", headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
