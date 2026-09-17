import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "@/lib/auth";
import { findEndUserTeamBySlug } from "@/lib/my-agents";
import { checkoutHref, listPlans, type AgentPlan } from "@/lib/plans";

// WHAT THIS CUSTOMER CAN BUY, AND THE LINK THAT BUYS IT.
//
// Unlike its neighbours in this directory, nothing here is proxied to the
// agent Worker: `agent_plan` is D1, and the agent Worker never reads D1. So
// this route answers on its own.
//
// THE CHECKOUT LINK IS BUILT SERVER-SIDE AND THE ID IS NEVER SENT ON ITS OWN.
// `end_user.id` is the reference Stripe echoes back on the completed session,
// which is what lets a payment be matched to a person without guessing from a
// billing email. It is also, by design, an id scoped to one organization so
// that two builders cannot compare notes and discover a shared customer - so
// it goes exactly one place: into the query string of the link belonging to
// the operator it already identifies this person to. The browser gets a URL,
// not an identifier it could send anywhere else.
//
// `findEndUserTeamBySlug`, NOT the self-provisioning lookup: buying something
// is a sentence only an existing customer can say. Somebody who has never used
// this operator's agents gets a 404 rather than an `end_user` row written for
// them by a page they merely opened.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!team || !agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }

  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  const relationship = await findEndUserTeamBySlug(env.DB, {
    userId: session.user.id,
    slug: team,
  });
  if (!relationship) return Response.json({ error: "not a customer of this team" }, { status: 404 });

  const plans = await listPlans(env.DB, {
    organizationId: relationship.organizationId,
    agentName: agent,
  });
  return Response.json({
    plans: plans.map((plan: AgentPlan) => ({
      ...plan,
      // The one field the client actually acts on. Null for a free tier, which
      // is what makes "no button here" the rendered result rather than a link
      // to nowhere.
      checkoutHref: checkoutHref(plan, relationship.endUserId),
    })),
  });
}
