import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Every agent's connections in one read (9 Sep 2026). Backs /connections'
// overview and the fleet graph's trigger column - see the agent Worker's own
// route comment for why this has to fan out across agent Durable Objects
// rather than read a table. Same plain proxy shape as every other
// api/team/* route; the agent Worker does all the validation.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  const res = await env.AGENT.fetch(new URL("https://agent/api/team/connections/overview"), {
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
