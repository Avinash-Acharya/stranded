import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "@/lib/auth";
import { agentListingHref, customerAgentHref } from "@/lib/customer-nav";
import { mintEndUserToken } from "@/lib/end-user-token";
import { checkoutHref, listPlansBySlug } from "@/lib/plans";
import { memberOrgIdBySlug } from "@/lib/team-lookup";
import { DIRECTORY_LINKED } from "@/lib/features";

// "CHOOSE THIS TIER" ON THE PUBLIC LISTING (26 Sep 2026).
//
// A customer used to read the prices on `/<team>/<agent>`, press "Start using
// it", sign in, and only then meet a Pay button inside their dashboard. The
// reason was sound - a payment is matched by `client_reference_id`, which is
// the reader's `end_user.id`, and a stranger on a public page has none - but it
// put the decision one screen away from the page that made the case for it.
//
// This route keeps the rule and moves the button. The listing links here; a
// visitor without a session is sent to sign in and comes straight back; then
// they are enrolled with this operator (choosing to pay IS turning up, the same
// act that opening the chat is) and handed to the builder's own checkout with
// the reference on it. The builder's Stripe link sends them on to the chat
// afterwards - the Pricing tab tells the builder to set that redirect.
//
// A plain 302 at every exit: this is a navigation, not an API call.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  const planId = url.searchParams.get("plan");
  const to = (path: string) => Response.redirect(new URL(path, url.origin).toString(), 302);
  if (!team || !agent || !planId) return to(DIRECTORY_LINKED ? "/directory" : "/dashboard");

  const { env } = await getCloudflareContext({ async: true });
  const plan = (await listPlansBySlug(env.DB, { teamSlug: team, agentName: agent })).find(
    (p) => p.id === planId,
  );
  // An archived or unknown tier: back to the page, which shows what is on sale now.
  if (!plan) return to(agentListingHref(team, agent));
  // A free tier has nothing to pay; the chat claims it on connect.
  if (!plan.checkoutUrl) return to(customerAgentHref(team, agent, "chat"));

  // Same best-effort edge limiter as the chat's own mint route, since this one
  // writes the same `end_user` row.
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!(await env.PUBLIC_CHAT_TOKEN_LIMITER.limit({ key: ip })).success) {
    return to(agentListingHref(team, agent));
  }

  const session = await createAuth(env).api.getSession({ headers: request.headers });
  if (!session) return to(`/login?next=${encodeURIComponent(url.pathname + url.search)}`);

  // The operator's own people use their agent without paying for it.
  if (await memberOrgIdBySlug(env.DB, { userId: session.user.id, slug: team })) {
    return to(customerAgentHref(team, agent, "chat"));
  }

  const minted = await mintEndUserToken(env, request.headers, { teamSlug: team, agentName: agent });
  if (!minted.ok) return to(agentListingHref(team, agent));

  return Response.redirect(checkoutHref(plan, minted.endUserId) ?? plan.checkoutUrl, 302);
}
