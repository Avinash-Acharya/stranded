import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Block 9: proxies the onboarding key-paste form straight through to the
// agent Worker's validated /api/team/credential endpoint. The browser never
// sees CREDENTIAL_KEY or talks to `agent` directly - same pattern as every
// other api/team/* route.
export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const body = await request.text();
  const res = await env.AGENT.fetch("https://agent/api/team/credential", {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
    body,
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
