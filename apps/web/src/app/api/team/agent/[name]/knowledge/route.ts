import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Knowledge ingestion (Tier 1, pivot doc §9) - the builder-facing half of
// `search_knowledge`. Same proxy shape as every other api/team/* route: mint a
// capability token, forward verbatim, return the agent Worker's status and
// body as-is. The role gate lives on the agent side, like config's does.
//
// THE BODY IS STREAMED THROUGH, NOT PARSED. A POST here is one of three
// things - JSON with `text`, JSON with `url`, or a multipart upload - and this
// route has no reason to know which. Reading it would mean buffering an
// 8 MB PDF in this Worker to hand the same bytes to the next one, and
// re-encoding a multipart body correctly is a way to corrupt uploads for no
// benefit. `duplex: "half"` is required whenever a request body is a stream.

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  const { name } = await params;
  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/knowledge`,
    { headers: { Authorization: `Bearer ${minted.token}` } },
  );
  return Response.json(await res.json(), { status: res.status });
}

export async function POST(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  const { name } = await params;
  const headers = new Headers({ Authorization: `Bearer ${minted.token}` });
  // Carried through because the agent side dispatches on it: multipart means
  // an upload, anything else means JSON. The boundary parameter matters too,
  // which is why this is copied rather than reconstructed.
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);

  const res = await env.AGENT.fetch(
    `https://agent/api/team/agent/${encodeURIComponent(name)}/knowledge`,
    {
      method: "POST",
      headers,
      body: request.body,
      duplex: "half",
    } as RequestInit,
  );
  return Response.json(await res.json(), { status: res.status });
}
