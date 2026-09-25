import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "@/lib/auth";
import { findEndUserTeamBySlug } from "@/lib/my-agents";
import { memberOrgIdBySlug } from "@/lib/team-lookup";
import { proxyToEndUserApi } from "@/lib/end-user-proxy";
import { builderRecipients, notify } from "@/lib/notifications";
import {
  deleteOwnReview,
  isValidRating,
  normaliseAuthorName,
  normaliseBody,
  readOwnReview,
  upsertReview,
} from "@/lib/reviews";

// WRITING A REVIEW, WHICH IS MOSTLY THE QUESTION OF WHO MAY (22 Sep 2026).
//
// NOT A `proxyToEndUserApi` ROUTE LIKE ITS NEIGHBOURS, and the reason is the
// storage rather than the authentication: a review lives in D1, because a
// stranger on the public directory has to be able to read it without waking
// anybody's Durable Object (see `lib/reviews.ts`). So this route resolves the
// session itself, the way `/api/me/summary` does.
//
// ELIGIBILITY IS THE ONE THING IT CANNOT DECIDE ALONE. "Has this person
// actually used this agent" is a run count, and run counts live on the
// operator's own TeamDO - which is exactly what makes the rule unforgeable
// from this side. So the POST asks the agent Worker first, through the same
// proxy every other customer route uses, and writes nothing if the answer is
// zero. A signed-in stranger and a competitor with ten Google accounts both
// fail that check without any of this having to guess at their motives.
//
// THE GET IS THE FORM'S OWN READ - am I allowed, and what did I say last
// time. The PUBLIC list is not here: the listing page renders it server-side
// straight out of D1, so a visitor who is not signed in still reads the
// reviews.

export const dynamic = "force-dynamic";

/** The caller's `end_user` row for this team, or the reason there is none.
 *  Nothing below may take an organization id from the request - this is the
 *  only thing that produces one, and it is derived from the session. */
async function resolveCustomer(request: Request, teamSlug: string) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return { ok: false as const, status: 401, error: "unauthenticated" };
  const team = await findEndUserTeamBySlug(env.DB, { userId: session.user.id, slug: teamSlug });
  if (!team) {
    // Deliberately the same answer a team that does not exist would get. Who
    // is a customer of whom is not a fact this endpoint hands out.
    return { ok: false as const, status: 404, error: "not found" };
  }
  // The org's own people use their agent as customers to test it, and those
  // runs made them "eligible" - a builder could rate their own agent five
  // stars (25 Sep 2026). A member is never a reviewer.
  const member = (await memberOrgIdBySlug(env.DB, { userId: session.user.id, slug: teamSlug })) !== null;
  return { ok: true as const, env, team, member, accountName: session.user.name ?? null };
}

/** How many runs this person has against this agent, from the operator's own
 *  TeamDO. Zero on any failure: an eligibility check that fails OPEN would be
 *  a check that a flaky RPC turns off. */
async function runCountFor(request: Request, team: string, agent: string): Promise<number> {
  try {
    const res = await proxyToEndUserApi(request, { team, path: "/api/end-user/overview" });
    if (!res.ok) return 0;
    const body = (await res.json()) as { agents?: { name: string; runCount?: number }[] };
    return body.agents?.find((row) => row.name === agent)?.runCount ?? 0;
  } catch {
    return 0;
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const teamSlug = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!teamSlug || !agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  const resolved = await resolveCustomer(request, teamSlug);
  if (!resolved.ok) {
    return Response.json({ error: resolved.error }, { status: resolved.status });
  }
  const { env, team } = resolved;
  if (resolved.member) {
    return Response.json({ eligible: false, runCount: 0, own: null, suggestedName: null, member: true });
  }
  const [own, runs] = await Promise.all([
    readOwnReview(env.DB, {
      organizationId: team.organizationId,
      agentName: agent,
      endUserId: team.endUserId,
    }),
    runCountFor(request, teamSlug, agent),
  ]);
  return Response.json({
    // Somebody who already wrote one stays eligible to EDIT it even if their
    // run history were later pruned - taking away the ability to reword or
    // withdraw your own published words is not a thing to build.
    eligible: runs > 0 || own !== null,
    runCount: runs,
    own,
    // The form prefills with this and the author may change it before
    // posting. See `agentReview.authorName` for why it is a copy rather than
    // a join.
    suggestedName: resolved.accountName,
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    team?: string;
    agent?: string;
    rating?: unknown;
    body?: unknown;
    authorName?: unknown;
  };
  if (!body.team || !body.agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  if (!isValidRating(body.rating)) {
    return Response.json({ error: "rating must be a whole number from 1 to 5" }, { status: 400 });
  }
  const resolved = await resolveCustomer(request, body.team);
  if (!resolved.ok) {
    return Response.json({ error: resolved.error }, { status: resolved.status });
  }
  const { env, team } = resolved;
  if (resolved.member) {
    return Response.json({ error: "You cannot review an agent your own org runs." }, { status: 403 });
  }
  const existing = await readOwnReview(env.DB, {
    organizationId: team.organizationId,
    agentName: body.agent,
    endUserId: team.endUserId,
  });
  if (!existing && (await runCountFor(request, body.team, body.agent)) === 0) {
    return Response.json(
      { error: "You can review an agent once you have used it." },
      { status: 403 },
    );
  }
  await upsertReview(env.DB, {
    organizationId: team.organizationId,
    agentName: body.agent,
    endUserId: team.endUserId,
    rating: body.rating,
    body: normaliseBody(body.body),
    authorName: normaliseAuthorName(body.authorName, resolved.accountName),
  });
  // The builder hears about a NEW review, not every edit of one - and only
  // once per review, whatever the customer does afterwards.
  if (!existing) {
    await notify(env, await builderRecipients(env.DB, team.organizationId), {
      kind: "new_review",
      title: `New ${body.rating}-star review on ${body.agent}`,
      body: normaliseBody(body.body),
      href: `/${team.slug}/${encodeURIComponent(body.agent)}#reviews`,
      dedupeKey: `review:${body.agent}:${team.endUserId}`,
    }).catch(() => {});
  }
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const url = new URL(request.url);
  const teamSlug = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!teamSlug || !agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  const resolved = await resolveCustomer(request, teamSlug);
  if (!resolved.ok) {
    return Response.json({ error: resolved.error }, { status: resolved.status });
  }
  // Scoped by `endUserId` in the WHERE clause rather than checked first: the
  // same reasoning `rateRun` gives agent-side. A delete that can only ever
  // match your own row cannot be pointed at somebody else's.
  await deleteOwnReview(resolved.env.DB, {
    organizationId: resolved.team.organizationId,
    agentName: agent,
    endUserId: resolved.team.endUserId,
  });
  return Response.json({ ok: true });
}
