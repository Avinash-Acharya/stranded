import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Task 8 of the onboarding redesign: the web-side wiring for the new
// POST /api/team/agent/:name/tasks/:taskId/run route in apps/agent - the
// "Run now" button on the onboarding "Meet your agent" card (and reusable
// later from the agent edit page for any other task row). Same proxy shape
// as every other api/team/* route: mint a capability token, forward
// verbatim, return the agent Worker's status/body as-is.
//
// Owner/admin. This used to have no role gate, on the reasoning that "any
// team member can trigger a run the same way any member can view a config"
// - which conflates reading with executing. A run spends the team's LLM
// budget, uses every tool that task is allowed, and can send mail, write
// memory, or call a vendor API; it was also a way around the run_agent
// approval workflow, which exists precisely so that a member's request to
// run an agent needs an owner/admin decision. Cheap defense-in-depth as
// usual: the agent-side route re-derives role from the verified token and
// is the real enforcement point.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ name: string; taskId: string }> },
) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { name, taskId } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/tasks/${encodeURIComponent(taskId)}/run`,
    { method: "POST", headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
