import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { mintAgentToken } from "@/lib/agent-token";
import * as schema from "@/lib/db/schema";

// KB §9c.5 / build-order item 14b: the only place that can actually offboard
// a team - apps/agent's DOs hold the archive/destroy primitives, but never
// read D1 (KB §14a.2), so this is the one place that can sequence both.
//
// Delete order matters: archive (harmless, read-only) -> D1 rows (destructive
// but the archive still exists to fall back on) -> R2 skills prefix (stub
// today, see below) -> DOs last. The DO destroy step is the one true point
// of no return, so it only runs after everything upstream of it has
// actually succeeded.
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

  // member/invitation/activation_event all cascade off organization.id
  // (onDelete: "cascade" in schema.ts) - one delete here is the whole D1
  // side of offboarding.
  const db = drizzle(env.DB, { schema });
  await db.delete(schema.organization).where(eq(schema.organization.id, minted.teamId));

  // KB §9a.4's per-team R2 skills prefix doesn't exist in this codebase yet
  // (no R2 binding for it anywhere) - nothing to delete today. Left as an
  // explicit stub, in its correct place in the sequence, so it isn't
  // silently forgotten once skills ship.
  // TODO(skills): delete the `teams/{teamId}/` R2 skills prefix here.

  const destroyRes = await env.AGENT.fetch("https://agent/api/team/offboard/destroy", {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  const destroyData = await destroyRes.json<Record<string, unknown>>();
  return Response.json({ archiveKeys, ...destroyData }, { status: destroyRes.status });
}
