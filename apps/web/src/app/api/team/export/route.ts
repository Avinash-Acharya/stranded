import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";

// Export (pivot doc §10) - the same mint-and-forward proxy every other
// api/team/* route is, with one difference: the response body is passed
// through as a STREAM rather than parsed and re-serialised.
//
// Every sibling route here ends in `Response.json(await res.json(), ...)`,
// which is right for a page of rows and wrong for this: a maxed-out team's
// export is tens of megabytes, and `await res.json()` would buffer all of it
// in this Worker, parse it into objects, and stringify it again - three copies
// of the thing the agent Worker deliberately never held even one of.
//
// The role gate, the rate window and the filename all live on the agent side.
// This route adds no policy of its own; it only carries bytes and the two
// headers that make a browser save them.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  const res = await env.AGENT.fetch("https://agent/api/team/export", {
    headers: { Authorization: `Bearer ${minted.token}` },
  });

  // A refusal (403 member, 429 rate window) comes back as JSON, not as a
  // download - forwarded as-is so the page can show what it says instead of
  // saving a file named after the team that contains an error message.
  if (!res.ok) {
    return Response.json(await res.json(), { status: res.status });
  }

  const headers = new Headers({
    "content-type": res.headers.get("content-type") ?? "application/json",
    "cache-control": "no-store",
  });
  const disposition = res.headers.get("content-disposition");
  if (disposition) headers.set("content-disposition", disposition);

  return new Response(res.body, { status: 200, headers });
}
