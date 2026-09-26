import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "@/lib/auth";
import { proxyToEndUserApi } from "@/lib/end-user-proxy";
import { readBalance } from "@/lib/entitlements";
import { claimFreeTier, resyncGrants } from "@/lib/free-tier";
import { findEndUserTeamBySlug } from "@/lib/my-agents";
import { memberOrgIdBySlug } from "@/lib/team-lookup";

// WHAT THIS CUSTOMER HAS LEFT (17 Sep 2026) - the read behind "43 of 100 runs
// used" on their own dashboard.
//
// THE NUMBER COMES FROM THE AGENT WORKER, NOT FROM D1, and that is not an
// implementation detail a future refactor may quietly reverse. D1 knows what
// was PAID; only TeamDO knows what has been SPENT, because spending happens on
// the hot path of every turn and a cross-worker write there would put a
// network hop between a customer and a reply. Answering this from the ledger
// alone would show a balance that never goes down.
//
// So this route does three things in order, and the order is the point:
//
//   1. CLAIM. If the agent has a tier that costs nothing and this customer
//      has not had this period's runs from it, hand them over. Opening a
//      billing page is as good a "they turned up" signal as opening a chat,
//      and a customer who has never chatted should not be told they have
//      nothing when a free tier is sitting there.
//   2. ASK. Proxy to the agent Worker, which owns the counter.
//   3. REPAIR, only when the answer looks like the one failure this design
//      has. See below.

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

  // The non-provisioning lookup, same as /api/me/plans: asking what you have
  // left is a sentence only an existing customer can say, and a read must
  // never be what enrols somebody into a team.
  const relationship = await findEndUserTeamBySlug(env.DB, {
    userId: session.user.id,
    slug: team,
  });
  if (!relationship) return Response.json({ error: "not a customer of this team" }, { status: 404 });

  // The org's own members are not metered (TeamDO.admitTurn), so they have
  // no balance to show and no plan to be asked to buy.
  if (await memberOrgIdBySlug(env.DB, { userId: session.user.id, slug: team })) {
    return Response.json({ name: agent, metered: false, member: true });
  }

  await claimFreeTier(env, {
    organizationId: relationship.organizationId,
    endUserId: relationship.endUserId,
    agentName: agent,
  });

  const first = await proxyToEndUserApi(request, {
    team,
    path: "/api/end-user/allowance",
    search: { agent },
  });
  if (!first.ok) return first;

  const body = (await first.json().catch(() => null)) as {
    metered?: boolean;
    remaining?: number;
    everGranted?: boolean;
    resetsAt?: number | null;
  } | null;
  if (!body) return Response.json({ error: "unreadable answer" }, { status: 502 });

  // THE REPAIR PATH, for the one failure this design can have: the payment
  // was recorded in D1 and the push into the meter did not land. The symptom
  // is a customer who paid and cannot run anything, and the moment they
  // notice is the moment they open this page - so this is where it is fixed,
  // rather than by a job that would have to run for everybody to catch the
  // handful it helps.
  //
  // NARROWLY TRIGGERED. Only when the agent charges AND the customer is at
  // zero AND the meter has never seen a grant for them. A customer who has
  // simply used up their month has `everGranted` true and never reaches this,
  // so the ordinary case costs no extra reads at all.
  //
  // Re-pushing cannot restore spent runs to somebody who spent them: a push
  // is idempotent on `grantKey` and never overwrites the `used` count, which
  // lives only on the far side. The worst case is one wasted round trip.
  if (body.metered === true && body.remaining === 0 && body.everGranted === false) {
    const repushed = await resyncGrants(env, {
      organizationId: relationship.organizationId,
      endUserId: relationship.endUserId,
      agentName: agent,
    });
    if (repushed > 0) {
      return proxyToEndUserApi(request, {
        team,
        path: "/api/end-user/allowance",
        search: { agent },
      });
    }
  }

  // A CANCELLED PLAN STILL HAS A DATE (27 Sep 2026) - the day its paid runs
  // run out - and "renews" under it is a promise nobody is going to keep. The
  // meter never hears about a cancellation; only the ledger does, so it is
  // read here, and only when there is a date for it to change the meaning of.
  if (body.metered === true && body.resetsAt) {
    const { cancelled } = await readBalance(env.DB, {
      endUserId: relationship.endUserId,
      agentName: agent,
    });
    return Response.json({ ...body, cancelled });
  }

  return Response.json(body);
}
