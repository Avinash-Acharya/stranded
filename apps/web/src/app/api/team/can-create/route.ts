import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "@/lib/auth";
import { userAlreadyOwnsATeam } from "@/lib/team-creation";

// Whether this account may still create a team (one per user, KB §14c item
// 8). Answered here rather than derived client-side from the organization
// list: the client only sees organizations, not which of them it owns, and
// the `createdBy` field it *could* have read is NULL on every organization
// created before that column shipped - which is what let "New team" keep
// showing to owners who had already used their one create.
//
// Same predicate the create hook itself enforces (team-creation.ts), so this
// can never advertise a create that the server would then refuse. No active
// organization is required - the answer is about the user, not a team.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  return Response.json({ canCreate: !(await userAlreadyOwnsATeam(env.DB, session.user.id)) });
}
