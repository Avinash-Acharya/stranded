import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintEndUserToken } from "@/lib/end-user-token";
import { claimFreeTier } from "@/lib/free-tier";
import { getPublishedListing } from "@/lib/listings";

// Duplicated from apps/agent's END_USER_AVAILABILITY_PATH rather than
// imported - the two Workers are separate builds with separate tsconfigs
// and nothing in this app has ever imported from that one (the existing
// cross-app references are all comments). Same trade free-pro.ts already
// makes for PLAN_LIMITS. If this string moves, the symptom is this route
// 404ing every connection, which the page surfaces verbatim.
const END_USER_AVAILABILITY_PATH = "/api/end-user/availability";

// End-user auth's mint route (pivot doc §8, 14 Sep 2026) - the public
// /<team>/<agent> chat page's counterpart to /api/agent-token, minus that
// route's ?verify=1 debug branch (not needed on a public surface). Same
// direct-browser-to-agent shape as the builder path (KB §14a): this mints
// the token, the browser opens the WebSocket itself.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!team || !agent) {
    return Response.json({ error: "team and agent query params are both required" }, { status: 400 });
  }

  // Edge, best-effort noise-shedding only (wrangler.jsonc's own comment) -
  // keyed on IP since this route has no team/agent relationship to key on
  // until after the D1 write below, unlike apps/agent's per-team limiters.
  const callerIp = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const edgeLimited = await env.PUBLIC_CHAT_TOKEN_LIMITER.limit({ key: callerIp });
  if (!edgeLimited.success) {
    return Response.json({ error: "Too many requests - try again shortly." }, { status: 429 });
  }

  const minted = await mintEndUserToken(env, request.headers, { teamSlug: team, agentName: agent });
  if (!minted.ok) {
    return Response.json({ error: minted.error }, { status: minted.status });
  }

  // THE FREE TIER (17 Sep 2026). A customer is about to start a
  // conversation, so if this agent offers a tier that costs nothing, this is
  // the moment they get this period's runs from it.
  //
  // HERE rather than anywhere that runs on its own, which is the whole
  // design: no scheduled job hands out free months, a customer who never
  // returns is granted nothing, and the key carries the calendar period so
  // firing on every single connection grants exactly one period's worth.
  // See free-tier.ts for why a zero-price tier is the one case allowed to
  // create a period without a payment.
  //
  // Awaited but never able to fail this route - `claimFreeTier` swallows its
  // own errors and reports a reason, because a customer who is PAYING must
  // not be kept out of a chat by a problem with a tier they are not on.
  await claimFreeTier(env, {
    organizationId: minted.teamId,
    endUserId: minted.endUserId,
    agentName: agent,
  });

  // Confirm the agent still exists before handing back a token (14 Sep 2026,
  // live-caught). The browser cannot read the status of a failed WebSocket
  // upgrade, so a deleted agent used to surface as an endless
  // "connecting… reconnecting…" cycle on the chat page rather than as an
  // answer. Asked here, server-side, so the page gets a real 404 it can
  // render once and stop retrying. One extra subrequest per connection, not
  // per message.
  const probe = await env.AGENT.fetch(`https://agent${END_USER_AVAILABILITY_PATH}`, {
    headers: { Authorization: `Bearer ${minted.token}` },
  });
  if (!probe.ok) {
    const body = (await probe.json().catch(() => ({}))) as { error?: string };
    return Response.json(
      { error: body.error ?? "This agent is no longer available.", unavailable: true },
      { status: probe.status },
    );
  }

  // The probe also carries what the agent is CALLED and what it is FOR, both
  // already on the registry row it had to read anyway. Passed through so the
  // public page can put a name and a sentence in front of a visitor instead of
  // an internal agent id - see that page for why it had neither.
  const info = (await probe.json().catch(() => ({}))) as { displayName?: string };

  // THE LINE UNDER THE NAME IS THE LISTING'S SUMMARY, never the probe's
  // `purpose` (owner, 30 Sep 2026). `purpose` is the first line of the
  // builder's instructions, and customers are no longer shown any of them -
  // the summary is the sentence the builder wrote for the public.
  const listing = await getPublishedListing(env.DB, { teamSlug: team, agentName: agent }).catch(() => null);

  return Response.json({
    token: minted.token,
    agentUrl: env.AGENT_PUBLIC_URL,
    displayName: info.displayName ?? agent,
    purpose: listing?.summary ?? null,
  });
}
