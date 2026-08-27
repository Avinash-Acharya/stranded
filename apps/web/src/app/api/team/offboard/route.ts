import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { mintAgentToken } from "@/lib/agent-token";
import * as schema from "@/lib/db/schema";

// KB §9c.5 / build-order item 14b: the only place that can actually offboard
// a team - apps/agent's DOs hold the archive/destroy primitives, but never
// read D1 (KB §14a.2), so this is the one place that can sequence both.
//
// Delete order matters: archive (harmless, read-only) -> DOs (agent teardown,
// the one true point of no return) -> D1 rows -> R2 skills prefix (stub
// today, see below). D1 comes AFTER destroy, not before: `organization` cascades
// to `member`, which is what every later request's own mintAgentToken/
// getActiveMemberRole call needs to re-authenticate as this team. Deleting it
// first meant a failed destroy (agent DOs stuck, a real and observed case -
// see agent-destroy.ts) left the team's D1 row gone while its DOs were still
// live and undestroyed - "the team was left intact, retry" was what the
// response claimed, but there was no longer any team to retry through: the
// owner's session could no longer resolve membership for an org D1 had
// already forgotten. Ordering destroy first means a failure here leaves D1
// (and therefore the owner's ability to retry through the normal UI)
// untouched - the whole point of the archive/destroy split in the first
// place.
export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }
  // Stricter than every other role gate in this app (those accept admin or
  // owner) - offboarding is irreversible, so only the owner can trigger it.
  // Cheap defense-in-depth only - the agent-side routes re-derive role from
  // the verified JWT themselves, which is the real enforcement point.
  if (minted.role !== "owner") {
    return Response.json({ error: "owner required" }, { status: 403 });
  }

  const archiveRes = await env.AGENT.fetch("https://agent/api/team/offboard/archive", {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  if (!archiveRes.ok) {
    const data = await archiveRes.json();
    return Response.json(data, { status: archiveRes.status });
  }
  const archiveKeys = await archiveRes.json();

  const destroyRes = await env.AGENT.fetch("https://agent/api/team/offboard/destroy", {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const destroyData = await destroyRes.json<Record<string, unknown>>();
  if (!destroyRes.ok) {
    // Agent teardown failed (e.g. a stuck DO) - D1 is deliberately left
    // untouched here so the team, and the owner's membership in it, are
    // still real: they can retry the stuck agent from /agents and re-run
    // offboarding, exactly like the error message says.
    return Response.json({ archiveKeys, ...destroyData }, { status: destroyRes.status });
  }

  // member/invitation/activation_event all cascade off organization.id
  // (onDelete: "cascade" in schema.ts) - one delete here is the whole D1
  // side of offboarding. Only reached once every agent DO is actually gone.
  const db = drizzle(env.DB, { schema });
  await db.delete(schema.organization).where(eq(schema.organization.id, minted.teamId));

  // KB §9a.4's per-team R2 skills prefix doesn't exist in this codebase yet
  // (no R2 binding for it anywhere) - nothing to delete today. Left as an
  // explicit stub, in its correct place in the sequence, so it isn't
  // silently forgotten once skills ship.
  // TODO(skills): delete the `teams/{teamId}/` R2 skills prefix here.

  return Response.json({ archiveKeys, ...destroyData }, { status: destroyRes.status });
}
