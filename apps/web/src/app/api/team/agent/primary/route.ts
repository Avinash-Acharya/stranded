import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Task 8 of the onboarding redesign: the web-side wiring for the new
// POST /api/team/agent/primary route in apps/agent - called once, at the
// end of the onboarding calibration phase, to create the team's primary
// agent (`agent_default`). Same proxy shape as every other api/team/*
// route: mint a capability token, forward verbatim, return the agent
// Worker's status/body as-is. Idempotent on the agent side, so calling this
// twice (a slow network retry during onboarding) is safe.
export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  // Cheap defense-in-depth only - the agent-side route re-derives role from
  // the verified JWT itself, which is the real enforcement point.
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  // The body carries the name the builder typed. It was dropped here until
  // 23 Sep 2026, so every team's first agent was called "agent".
  const res = await env.AGENT.fetch("https://agent/api/team/agent/primary", {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
    body: await request.text(),
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
