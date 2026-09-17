import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";
import { unpublishListing } from "@/lib/listings";

// Task 6 of the onboarding redesign: the web-side wiring for Task 4's
// DELETE /api/team/agent/:name (archiving a non-primary agent from its edit
// page) that Task 4 itself left unbuilt on the `apps/web` side - same proxy
// shape as every other api/team/* route (mint a capability token, forward
// verbatim, return the agent Worker's status/body as-is).
export async function DELETE(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  // Cheap defense-in-depth only - the agent-side route re-derives role from
  // the verified JWT itself, which is the real enforcement point.
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { name } = await params;
  const res = await env.AGENT.fetch(`https://agent/api/team/agent/${encodeURIComponent(name)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const data = await res.json();

  // The public listing goes with it (17 Sep 2026). `agent_listing` is a D1
  // table and the agent Worker cannot reach D1 at all, so nothing on that side
  // can take a listing down - which would leave the directory advertising an
  // agent that no longer exists, linking at a page that cannot load.
  //
  // Unpublish rather than delete: the row is keyed on the name, and a name
  // that has been used is never reissued, so keeping it costs one row and
  // keeps the copy if the deletion is ever undone. Best-effort, after the
  // delete has actually succeeded - a listing that outlives its agent by a
  // few minutes is a much smaller problem than a failed take-down blocking
  // the deletion itself.
  if (res.ok) {
    await unpublishListing(env.DB, { organizationId: minted.teamId, agentName: name }).catch(
      () => {},
    );
  }

  return Response.json(data, { status: res.status });
}
