import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { createAuth } from "@/lib/auth";
import {
  MAX_POSTS_PER_USER_PER_DAY,
  MAX_TOTAL_POSTS,
  POST_WINDOW_MS,
  parseKindFilter,
  parseSort,
  validateNewPost,
} from "@/lib/feedback";
import * as schema from "@/lib/db/schema";
import { capture as captureAnalytics } from "@/lib/analytics";

// The feedback board's read and write. Signed-in only, in both directions:
// the unique index on (post_id, user_id) is the whole ballot-stuffing
// defence, and it only means anything if every voter is a real account. That
// also keeps the board off the public internet while the product is
// pre-launch - there is no crawler-facing surface here to cache or cap.
async function requireSession(env: CloudflareEnv, headers: Headers) {
  const auth = createAuth(env);
  return auth.api.getSession({ headers });
}

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const session = await requireSession(env, request.headers);
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  const url = new URL(request.url);
  // Parsed, not read: both come back as one of a fixed set of literals, so
  // neither can reach the query as arbitrary text.
  const sort = parseSort(url.searchParams.get("sort"));
  const kind = parseKindFilter(url.searchParams.get("kind"));

  const db = drizzle(env.DB, { schema });
  const score = sql<number>`coalesce(sum(${schema.feedbackVote.value}), 0)`;
  // The viewer's own ballot in the same pass, so the UI can show which way
  // they voted without a second query or a client-side guess.
  const myVote = sql<number>`coalesce(sum(case when ${schema.feedbackVote.userId} = ${session.user.id} then ${schema.feedbackVote.value} else 0 end), 0)`;

  const rows = await db
    .select({
      id: schema.feedbackPost.id,
      kind: schema.feedbackPost.kind,
      title: schema.feedbackPost.title,
      body: schema.feedbackPost.body,
      status: schema.feedbackPost.status,
      createdAt: schema.feedbackPost.createdAt,
      authorName: schema.user.name,
      authorId: schema.feedbackPost.userId,
      score,
      myVote,
    })
    .from(schema.feedbackPost)
    .leftJoin(schema.feedbackVote, eq(schema.feedbackVote.postId, schema.feedbackPost.id))
    .innerJoin(schema.user, eq(schema.user.id, schema.feedbackPost.userId))
    .where(kind ? eq(schema.feedbackPost.kind, kind) : undefined)
    .groupBy(schema.feedbackPost.id)
    // Score is computed, never stored: a counter maintained beside the rows
    // it counts drifts from them, and at this scale a SUM over an indexed
    // column costs nothing (KB 14c.1, same call as the approvals badge).
    .orderBy(
      sort === "new" ? desc(schema.feedbackPost.createdAt) : desc(score),
      desc(schema.feedbackPost.createdAt),
    )
    .limit(200);

  return Response.json({ posts: rows, viewerId: session.user.id });
}

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const session = await requireSession(env, request.headers);
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  const validated = validateNewPost(await request.json<Record<string, unknown>>());
  if (!validated.ok) return Response.json({ error: validated.error }, { status: 400 });

  const db = drizzle(env.DB, { schema });

  // Authenticated, but still a write into the D1 that holds every user,
  // session and organization row - the availability lesson from
  // capture-email applies to any write path, not only the anonymous one. A
  // real account raises the cost of a flood; these two bound it.
  const [{ recent }] = await db
    .select({ recent: count() })
    .from(schema.feedbackPost)
    .where(
      and(
        eq(schema.feedbackPost.userId, session.user.id),
        gte(schema.feedbackPost.createdAt, new Date(Date.now() - POST_WINDOW_MS)),
      ),
    );
  if (recent >= MAX_POSTS_PER_USER_PER_DAY) {
    return Response.json(
      { error: `That is ${MAX_POSTS_PER_USER_PER_DAY} posts today already — come back tomorrow.` },
      { status: 429 },
    );
  }

  const [{ total }] = await db.select({ total: count() }).from(schema.feedbackPost);
  if (total >= MAX_TOTAL_POSTS) {
    console.warn(`[stranded-web] feedback_post at capacity (${total}/${MAX_TOTAL_POSTS})`);
    return Response.json(
      { error: "The board is full — please email support instead." },
      { status: 503 },
    );
  }

  const id = crypto.randomUUID();
  await db.insert(schema.feedbackPost).values({
    id,
    userId: session.user.id,
    // Context on a bug report, never a filter - the board is one list for
    // everyone. Null is fine and expected for someone with no active team.
    organizationId: session.session.activeOrganizationId ?? null,
    kind: validated.post.kind,
    title: validated.post.title,
    body: validated.post.body,
  });

  // Posting it counts as being for it - otherwise every new item starts at
  // zero and reads as unwanted next to whatever is already on the board.
  await db.insert(schema.feedbackVote).values({
    id: crypto.randomUUID(),
    postId: id,
    userId: session.user.id,
    value: 1,
  });

  // Kind and length only - never the title or body. Those are the user's own
  // words about our product, and they are already readable on the board by
  // the people who should read them; a copy in a third-party analytics tool
  // is a second place to leak them from and adds nothing (see analytics.ts).
  // What this measures is *who bothers*: a team that files feedback is a team
  // still trying to make the product work, which is one of the stronger
  // early retention signals there is.
  await captureAnalytics(env, "stranded-web", {
    event: "feedback_posted",
    distinctId: session.user.id,
    teamId: session.session.activeOrganizationId ?? undefined,
    properties: { kind: validated.post.kind, hasBody: validated.post.body.length > 0 },
  });

  return Response.json({ id }, { status: 201 });
}
