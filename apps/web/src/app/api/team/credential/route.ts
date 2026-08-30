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
  // Same cheap defense-in-depth check every other mutating api/team/* route
  // carries; the agent-side route re-derives role from the verified JWT and
  // is the real enforcement point. Storing a key over the team's existing
  // one is the same power as deleting it, and that DELETE was gated from the
  // start - this one wasn't.
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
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
