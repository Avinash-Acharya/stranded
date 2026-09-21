import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// The agent's own first draft of its public listing (21 Sep 2026) - asked for
// once at the end of onboarding, and again from the Listing tab whenever a
// builder wants a fresh one.
//
// A POST, NOT A GET, although it reads nothing and writes nothing either.
// It spends a model call on the team's own key, so it must never be something
// a browser can be made to do by following a link, a prefetch or a refresh.
// The agent Worker's own route gates on owner/admin for the same reason.
//
// Same proxy shape as every other api/team/* route: mint a capability token,
// forward, return the agent Worker's status and body as-is. The draft is
// never persisted here - it goes to the form, the builder edits it, and their
// submit is what reaches the registry through config's PATCH.
export async function POST(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const { name } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/listing-draft`,
    { method: "POST", headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
