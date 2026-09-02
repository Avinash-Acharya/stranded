import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "@/lib/auth";
import { teamPlanSnapshot } from "@/lib/plan";

// What the active team is allowed to do: its plan, both ceilings, and how
// much of the people ceiling is already spent.
//
// Exists so the UI can say "8 of 10" and stop offering an invite it knows
// will be refused, instead of letting people find the cap by hitting it.
// Same snapshot function the enforcement hooks use (lib/plan.ts), so the
// number shown and the number enforced cannot disagree - the same reasoning
// as team/can-create's, which shares its predicate with the create hook.
//
// Readable by any member, not just owner/admin: "how many seats are left" is
// not privileged information about a team you are already in, and the page
// that shows it is already visible to everyone.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  const teamId = session.session.activeOrganizationId;
  if (!teamId) return Response.json({ error: "no active organization" }, { status: 400 });

  return Response.json(await teamPlanSnapshot(env.DB, teamId));
}
