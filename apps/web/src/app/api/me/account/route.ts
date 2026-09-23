import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { createAuth } from "@/lib/auth";
import * as schema from "@/lib/db/schema";
import { proxyToEndUserApi } from "@/lib/end-user-proxy";
import { listEndUserTeams } from "@/lib/my-agents";

// DELETE MY ACCOUNT (23 Sep 2026).
//
// In order, and each step only after the one before succeeded:
//   1. Refuse an OWNER of a team. Deleting them would leave a team, its
//      agents and its customers with nobody able to run or close it. They
//      close the team first (/org - the existing offboarding flow), then
//      delete themselves.
//   2. For every team this person is a CUSTOMER of, ask that team's agent
//      Worker to destroy their conversations and forget their connected
//      accounts (the agent-side `account/delete` route).
//   3. Delete the user row. Sessions, Google account link, memberships,
//      customer rows, reviews, entitlements and notifications all cascade.
//
// What is kept, deliberately: a builder's `billable_run` counts, which name
// an opaque id that no longer joins to anybody. OAuth grants are deleted here,
// but revoking them at Google is the person's own step - /privacy says so.
export async function DELETE(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const session = await createAuth(env).api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });
  const db = drizzle(env.DB, { schema });

  const memberships = await db
    .select({ role: schema.member.role })
    .from(schema.member)
    .where(eq(schema.member.userId, session.user.id));
  if (memberships.some((m) => m.role.split(",").includes("owner"))) {
    return Response.json(
      {
        error:
          "You own a team. Close it first from Org settings (that removes its agents and customers), then delete your account.",
      },
      { status: 409 },
    );
  }

  for (const team of await listEndUserTeams(env.DB, session.user.id)) {
    const res = await proxyToEndUserApi(request, {
      team: team.slug,
      path: "/api/end-user/account/delete",
      body: {},
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return Response.json(
        { error: `Could not delete your data with ${team.name}: ${body.error ?? res.status}. Nothing else was deleted; try again.` },
        { status: 502 },
      );
    }
  }

  await db.delete(schema.user).where(eq(schema.user.id, session.user.id));
  return Response.json({ ok: true });
}
