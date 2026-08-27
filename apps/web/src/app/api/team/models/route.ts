import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Multi-provider BYOK: lets the onboarding form fetch a real model list for
// the key someone just typed, before it's ever stored. Same mint-token +
// forward pattern as every other api/team/* route - the browser talks to
// `web`, never to `agent` directly. The key travels in a header, not the
// query string, both here and on to `agent` - it's a secret in flight.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const apiKey = request.headers.get("X-Llm-Api-Key");
  if (!apiKey) {
    return Response.json({ error: "X-Llm-Api-Key header required" }, { status: 400 });
  }

  const reqUrl = new URL(request.url);
  const provider = reqUrl.searchParams.get("provider") ?? "";
  const baseURL = reqUrl.searchParams.get("baseURL");
  const agentUrl = new URL("https://agent/api/team/models");
  agentUrl.searchParams.set("provider", provider);
  if (baseURL !== null) agentUrl.searchParams.set("baseURL", baseURL);
  const res = await env.AGENT.fetch(agentUrl.toString(), {
    headers: { Authorization: `Bearer ${minted.token}`, "X-Llm-Api-Key": apiKey },
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
