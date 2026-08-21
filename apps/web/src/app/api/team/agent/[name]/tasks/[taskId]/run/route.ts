import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Task 8 of the onboarding redesign: the web-side wiring for the new
// POST /api/team/agent/:name/tasks/:taskId/run route in apps/agent - the
// "Run now" button on the onboarding "Meet your agent" card (and reusable
// later from the agent edit page for any other task row). Same proxy shape
// as every other api/team/* route: mint a capability token, forward
// verbatim, return the agent Worker's status/body as-is.
//
// No role gate here - matches the agent-side route's own choice (see its
// comment in apps/agent/src/server.ts: it deliberately has no role check,
// same as the config GET route it sits next to - any team member can
// trigger a run the same way any member can view a config). The agent-side
// `runTaskNow` RPC itself is what decides `ok` vs. `missing_credentials`,
// not a permission check here.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ name: string; taskId: string }> },
) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const { name, taskId } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/tasks/${encodeURIComponent(taskId)}/run`,
    { method: "POST", headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
