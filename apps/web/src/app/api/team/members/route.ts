import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { createAuth } from "@/lib/auth";
import * as schema from "@/lib/db/schema";

// Backs the actor-attribution UI fix (KB §13's memory-write-path follow-up):
// activity/memory/approvals entries carry a raw `written_by`/`triggered_by`/
// `requested_by` value from `apps/agent` - either a real better-auth userId
// or the literal "scheduler" (team.ts's SCHEDULER_ATTRIBUTION). `apps/agent`
// never reads D1 (CLAUDE.md), so it has no way to resolve a userId to a
// name - that only exists here, in `web`, where D1 lives. This route is the
// one place that resolution happens, scoped to the caller's own active
// organization's membership so it can't be used to look up an arbitrary
// user outside the caller's team.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  const teamId = session.session.activeOrganizationId;
  if (!teamId) return Response.json({ error: "no active organization" }, { status: 400 });

  const db = drizzle(env.DB, { schema });
  const rows = await db
    .select({
      userId: schema.member.userId,
      name: schema.user.name,
      email: schema.user.email,
      username: schema.member.username,
    })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
    .where(eq(schema.member.organizationId, teamId));

  return Response.json({ members: rows });
}
