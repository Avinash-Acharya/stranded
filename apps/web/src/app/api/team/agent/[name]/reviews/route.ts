import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";
import { endUserRecipient, notify } from "@/lib/notifications";
import { replyToReview } from "@/lib/reviews";
import { resolveTeamIdBySlug } from "@/lib/team-lookup";

// THE BUILDER ANSWERING THEIR CUSTOMERS (23 Sep 2026). Reviews are the support
// channel for now; this is the builder's side of it.
//
// GET says whether the signed-in person may reply on this listing, so the
// public page can draw the control only for them. POST writes the reply and
// tells the reviewer. Both require owner/admin of the team that OWNS the
// listing - the slug on the page must resolve to the caller's active team.
async function authorise(request: Request, teamSlug: string | null) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok || minted.role === "member" || !teamSlug) return { ok: false as const, env };
  const team = await resolveTeamIdBySlug(env.DB, teamSlug);
  if (!team || team.teamId !== minted.teamId) return { ok: false as const, env };
  return { ok: true as const, env, teamId: minted.teamId, teamSlug };
}

export async function GET(request: Request) {
  const team = new URL(request.url).searchParams.get("team");
  const auth = await authorise(request, team);
  return Response.json({ canReply: auth.ok });
}

export async function POST(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const body = (await request.json().catch(() => ({}))) as {
    team?: string;
    reviewId?: string;
    reply?: unknown;
  };
  const auth = await authorise(request, body.team ?? null);
  if (!auth.ok) return Response.json({ error: "owner or admin of this agent's team required" }, { status: 403 });
  if (typeof body.reviewId !== "string" || typeof body.reply !== "string") {
    return Response.json({ error: "reviewId and reply are required" }, { status: 400 });
  }
  const endUserId = await replyToReview(auth.env.DB, {
    organizationId: auth.teamId,
    agentName: name,
    reviewId: body.reviewId,
    body: body.reply,
  });
  if (!endUserId) return Response.json({ error: "no such review" }, { status: 404 });
  if (body.reply.trim()) {
    const userId = await endUserRecipient(auth.env.DB, { organizationId: auth.teamId, endUserId });
    await notify(auth.env, userId ? [userId] : [], {
      kind: "review_reply",
      title: `The operator of ${name} replied to your review`,
      body: body.reply.trim().slice(0, 300),
      href: `/${auth.teamSlug}/${encodeURIComponent(name)}#reviews`,
    }).catch(() => {});
  }
  return Response.json({ ok: true });
}
