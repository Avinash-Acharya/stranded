import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const limit = new URL(request.url).searchParams.get("limit");
  const agentUrl = new URL("https://agent/api/team/activity");
  if (limit) agentUrl.searchParams.set("limit", limit);

  const res = await env.AGENT.fetch(agentUrl.toString(), {
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
