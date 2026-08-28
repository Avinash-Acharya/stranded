import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Task 9 of the onboarding redesign: web-side wiring for the new
// GET /api/team/connections read (apps/agent's server.ts) that backs the
// Connections screen - same proxy shape as every other api/team/* route.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  // Per-agent vendor connections (Aug 2026): forward `?agent=` straight
  // through - apps/agent's route validates it against the real registry
  // itself, this proxy has nothing useful to add by inspecting it first.
  const agent = new URL(request.url).searchParams.get("agent");
  const target = new URL("https://agent/api/team/connections");
  if (agent) target.searchParams.set("agent", agent);
  const res = await env.AGENT.fetch(target, {
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
