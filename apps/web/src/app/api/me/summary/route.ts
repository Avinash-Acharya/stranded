import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "@/lib/auth";
import { listEndUserTeams } from "@/lib/my-agents";

// "Is this person a customer of anything?" - one D1 read, and deliberately
// nothing more (15 Sep 2026).
//
// THE DEAD END THIS EXISTS TO CLOSE. Sign-in lands on `/overview`, `AppShell`
// sees a session with no active organization and sends it to `/org`, and `/org`
// with no teams renders "One last step — create your team". For a builder that
// is exactly right. For somebody who signed in from an agent's public page,
// has never wanted a team, and now has a dashboard full of their own agents,
// it is a demand to start building a product they came here to *use* - with no
// link anywhere out of it.
//
// A separate endpoint from `/api/me/agents` because the caller is a screen
// that is already a redirect target: it needs a yes/no, immediately, and
// `/api/me/agents` fans out to one Durable Object per builder to answer a
// question nobody on that screen asked.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  const teams = await listEndUserTeams(env.DB, session.user.id);
  // Counts and names only. The `endUserId` on each row is the opaque
  // per-organization identifier that goes into a capability token's subject,
  // and it has no business in a browser.
  return Response.json({
    teamCount: teams.length,
    teams: teams.map((t) => ({ slug: t.slug, name: t.name })),
  });
}
