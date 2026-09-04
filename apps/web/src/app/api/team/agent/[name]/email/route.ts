import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// The inbound email trigger's settings for one agent. Same proxy shape as the
// sibling webhook route: mint a capability token, forward verbatim, return the
// agent Worker's status/body as-is.
//
// Owner/admin on BOTH verbs. The GET returns the agent's inbound address, and
// that address IS the credential - there is no secret an ordinary mail client
// could present alongside it - so this is a credential read, not a form read.
// The check is repeated on the agent side, which re-derives role from the
// verified JWT; this one is the cheap early refusal.
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { name } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/email`,
    { headers: { Authorization: `Bearer ${minted.token}` } },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}

export async function POST(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { name } = await params;
  const body = await request.text();
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/email`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${minted.token}`, "content-type": "application/json" },
      body,
    },
  );
  const data = await res.json();
  return Response.json(data, { status: res.status });
}
