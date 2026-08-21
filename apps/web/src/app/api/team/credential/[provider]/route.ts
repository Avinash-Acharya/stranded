import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Task 9 of the onboarding redesign: web-side wiring for the new
// DELETE /api/team/credential/:provider (apps/agent's server.ts) - the
// Connections screen's disconnect action for a bucket-A credential. Same
// proxy shape and same defense-in-depth role check as every other
// owner/admin-gated api/team/* route (e.g. api/team/agent/[name]/route.ts).
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { provider } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/credential/${encodeURIComponent(provider)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
