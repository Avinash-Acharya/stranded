import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Task 7 of the onboarding redesign: the web-side wiring for Task 3's
// POST /api/team/agent (create a new, non-primary agent) - left unbuilt on
// the apps/web side until now because nothing in the UI needed to create an
// agent yet. The confirm-card (chat page) needs it for the "brand-new,
// not-yet-named agent" branch of a propose_config proposal: create the
// agent first (getting back its real slug name), then PATCH its config via
// the existing /api/team/agent/:name/config route. Same proxy shape as
// every other api/team/* route: mint a capability token, forward verbatim,
// return the agent Worker's status/body as-is.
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

  const body = await request.text();
  const res = await env.AGENT.fetch("https://agent/api/team/agent", {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
    body,
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
