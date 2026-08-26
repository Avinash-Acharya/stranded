import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Per-agent model selection: web-side wiring for the new GET/POST
// /api/team/llm-configs routes in apps/agent (server.ts) - backs the
// Connections screen's LLM-keys list and its "+ Add another model" form.
// Missed when that feature shipped (commit 2d859cc added the agent-side
// routes and the Connections page's calls to them, but never this proxy) -
// the page's fetch to a route that didn't exist here 404'd, which failed
// JSON parsing client-side and surfaced as the generic
// "Something went wrong" error, with nothing ever reaching the agent
// Worker to fail more specifically. Same proxy shape as every other
// api/team/* route: mint a capability token, forward verbatim, return the
// agent Worker's status/body as-is. GET has no role gate (any team member
// can see what's connected, matching GET /api/team/connections); POST is
// owner/admin gated as cheap defense-in-depth - the agent-side route
// re-derives role from the verified JWT itself, the real enforcement point.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const res = await env.AGENT.fetch("https://agent/api/team/llm-configs", {
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const body = await request.text();
  const res = await env.AGENT.fetch("https://agent/api/team/llm-configs", {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
    body,
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
