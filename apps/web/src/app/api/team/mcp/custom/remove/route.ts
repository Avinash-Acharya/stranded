import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Web-side wiring for POST /api/team/mcp/custom/remove (apps/agent's
// server.ts) - the Available-vendors "Remove" action that fully deletes a
// custom server's team-wide registration/credentials, not just one agent's
// live connection (see the agent route's own comment for why this is
// separate from /disconnect). Same shape as disconnect/route.ts next to
// this file - role-gate here too so a member never even reaches the agent
// Worker's own check.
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
  const res = await env.AGENT.fetch("https://agent/api/team/mcp/custom/remove", {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
    body,
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
