import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Task 6 of the onboarding redesign: the web-side wiring for the new
// GET/PATCH /api/team/agent/:name/config route in apps/agent - backs the
// `/agents/:name` edit page (GET to load the form, PATCH to submit it).
// Same proxy shape as every other api/team/* route: mint a capability
// token, forward verbatim, return the agent Worker's status/body as-is.
// GET has no role gate here (any team member can view) - the PATCH gate
// below is cheap defense-in-depth only; the agent-side route re-derives
// role from the verified JWT itself, which is the real enforcement point.
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const { name } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/config`,
    { headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { name } = await params;
  const body = await request.text();
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/config`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
      body,
    },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
