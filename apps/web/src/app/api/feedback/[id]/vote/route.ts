import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { createAuth } from "@/lib/auth";
import { parseVoteValue, resolveVote } from "@/lib/feedback";
import * as schema from "@/lib/db/schema";

// One ballot per person per post. This route decides what a click *means*
// (cast, flip, or withdraw - see resolveVote); the unique index on
// (post_id, user_id) is what makes that the only thing it can mean, even
// when two tabs race.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  const { id } = await params;
  const body = await request.json<{ value?: unknown }>();
  // Narrowed to exactly 1 or -1 rather than trusted: an unchecked number
  // here would let a single click carry any weight it liked.
  const clicked = parseVoteValue(body.value);
  if (clicked === null) return Response.json({ error: "value must be 1 or -1" }, { status: 400 });

  const db = drizzle(env.DB, { schema });

  const post = await db
    .select({ id: schema.feedbackPost.id })
    .from(schema.feedbackPost)
    .where(eq(schema.feedbackPost.id, id))
    .limit(1);
  if (post.length === 0) return Response.json({ error: "no such post" }, { status: 404 });

  const existing = await db
    .select({ id: schema.feedbackVote.id, value: schema.feedbackVote.value })
    .from(schema.feedbackVote)
    .where(and(eq(schema.feedbackVote.postId, id), eq(schema.feedbackVote.userId, session.user.id)))
    .limit(1);

  const previous = existing[0] ? ((existing[0].value > 0 ? 1 : -1) as 1 | -1) : null;
  const action = resolveVote(previous, clicked);

  if (action.kind === "insert") {
    await db.insert(schema.feedbackVote).values({
      id: crypto.randomUUID(),
      postId: id,
      userId: session.user.id,
      value: action.value,
    });
  } else if (action.kind === "update") {
    await db
      .update(schema.feedbackVote)
      .set({ value: action.value })
      .where(eq(schema.feedbackVote.id, existing[0].id));
  } else {
    await db.delete(schema.feedbackVote).where(eq(schema.feedbackVote.id, existing[0].id));
  }

  return Response.json({ myVote: action.kind === "delete" ? 0 : action.value });
}
