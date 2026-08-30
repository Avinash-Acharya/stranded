import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { createAuth } from "@/lib/auth";
import * as schema from "@/lib/db/schema";

// Per-team username (KB-adjacent, Aug 2026 multiplayer follow-up): unique
// per organizationId, not globally - member.username's own comment in
// schema.ts. This is the one write path; app-shell.tsx's UsernameGate is the
// one caller, blocking the app for a member whose row still has none.
const USERNAME_RE = /^[a-z0-9_-]{3,20}$/;

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  const teamId = session.session.activeOrganizationId;
  if (!teamId) return Response.json({ error: "no active organization" }, { status: 400 });

  const body = (await request.json().catch(() => null)) as { username?: unknown } | null;
  const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
  if (!USERNAME_RE.test(username)) {
    return Response.json(
      { error: "3-20 characters: lowercase letters, numbers, - or _" },
      { status: 400 },
    );
  }

  const db = drizzle(env.DB, { schema });
  let updated: { username: string | null }[];
  try {
    updated = await db
      .update(schema.member)
      .set({ username })
      .where(and(eq(schema.member.organizationId, teamId), eq(schema.member.userId, session.user.id)))
      .returning({ username: schema.member.username });
  } catch {
    // The other realistic failure on an update against a row that's
    // guaranteed to exist (the caller is a member, checked above): the
    // (organizationId, username) unique index rejecting a name already
    // taken on this team.
    return Response.json({ error: "That username is taken on this team" }, { status: 409 });
  }

  // `.returning()` is how a 0-row match (WHERE found nothing) gets told
  // apart from a real write - without it a stale/mismatched teamId silently
  // "succeeded" with nothing persisted, which is exactly how a second
  // account was able to appear to claim an already-taken name.
  if (updated.length === 0) {
    return Response.json({ error: "Could not find your membership on this team" }, { status: 400 });
  }

  return Response.json({ username });
}
