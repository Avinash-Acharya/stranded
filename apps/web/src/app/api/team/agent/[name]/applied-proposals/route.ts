import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Reload-safety for propose_config's confirm-card: returns the tool call ids
// of proposals in this agent's chat transcript that have already been
// applied, so the card renders as "Saved" after a page reload instead of
// offering Confirm a second time (apps/agent's recordAppliedProposal has the
// full reasoning). Same proxy shape as every other api/team/* route. No role
// gate - this is read-only, and a plain member can already read the very
// transcript these ids come from.
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const { name } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/applied-proposals`,
    { headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
