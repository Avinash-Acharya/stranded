import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// The team's hourly trigger budget (23 Sep 2026). A plain proxy: the agent
// Worker checks the role and the value.
async function forward(request: Request, method: "GET" | "PATCH") {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  const res = await env.AGENT.fetch("https://agent/api/team/limits", {
    method,
    headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
    ...(method === "PATCH" ? { body: await request.text() } : {}),
  });
  return Response.json(await res.json().catch(() => ({})), { status: res.status });
}

export const GET = (request: Request) => forward(request, "GET");
export const PATCH = (request: Request) => forward(request, "PATCH");
