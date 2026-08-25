import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Forwarded straight through to apps/agent's own query-param parsing
// (server.ts's /api/team/activity handler) - this proxy stays a thin,
// unopinionated passthrough rather than re-validating each filter, matching
// every other apps/web/api/team/* route's role in the two-Worker split
// (CLAUDE.md).
const FORWARDED_PARAMS = [
  "limit",
  "kind",
  "status",
  "agent",
  "actor",
  "q",
  "since",
  "until",
  "cursorCreatedAt",
  "cursorId",
] as const;

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const incoming = new URL(request.url).searchParams;
  const agentUrl = new URL("https://agent/api/team/activity");
  for (const key of FORWARDED_PARAMS) {
    const value = incoming.get(key);
    if (value) agentUrl.searchParams.set(key, value);
  }

  const res = await env.AGENT.fetch(agentUrl.toString(), {
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
