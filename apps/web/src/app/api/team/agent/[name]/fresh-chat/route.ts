import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// "Is this agent's transcript still the onboarding wizard's? Then clear it."
//
// Called once by the chat page on first load. The marker it consumes is set
// server-side when the primary agent is created, so no way of leaving
// onboarding - finishing it, taking the "Connections ->" link out of the
// connect step, or closing the tab - can leave the wizard's Q&A sitting at
// the top of someone's first real conversation.
//
// No role gate, matching the agent-side route: this fires on page load for
// whoever opens Chat first, and it can only ever clear a transcript nobody
// has opened yet. Same proxy shape as every other api/team/* route.
export async function POST(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const { name } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/fresh-chat`,
    { method: "POST", headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
