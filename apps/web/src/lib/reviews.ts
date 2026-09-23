import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

// RATINGS AND COMMENTS ON A PUBLIC AGENT PAGE (22 Sep 2026).
//
// WHY THE ELIGIBILITY RULE IS THE WHOLE FEATURE. A directory of agents built
// by strangers, with a five-star box anybody signed in can fill, is a
// directory ranked by whoever cares most - which is a competitor with ten
// minutes, or a builder with ten Google accounts. So a review is only
// writable by somebody with at least one RUN against that agent, which is a
// fact only the operator's own TeamDO holds and which therefore cannot be
// forged from this side. The check lives at the route because that is where
// the agent Worker can be reached; the table below simply refuses to hold two
// reviews from one person.
//
// WHAT IS DELIBERATELY NOT HERE. No moderation queue, no reporting, no
// builder reply, no voting on reviews. Each of those is a product with its
// own abuse surface, and none of them is needed to answer the question a
// stranger on the directory is actually asking. A builder who wants a review
// gone has the same recourse as anywhere else: ask us.
//
// THE SUMMARY ARITHMETIC IS PURE, separated from the query for the same
// reason `summariseWallet` and `summariseLedger` are - an average that can
// only be exercised by standing up a database is an average nobody exercises.

export type ReviewRow = {
  id: string;
  rating: number;
  body: string | null;
  authorName: string;
  /** The builder's public reply, if they have written one. */
  replyBody: string | null;
  replyAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ReviewSummary = {
  count: number;
  /** Mean rating, rounded to one decimal, or null when nobody has rated it.
   *  NULL RATHER THAN 0: an agent nobody has reviewed is not an agent rated
   *  zero, and drawing it as one would punish every new listing for being
   *  new. Every caller has to decide what "no reviews yet" looks like, which
   *  is the point. */
  average: number | null;
};

export function summariseReviews(ratings: number[]): ReviewSummary {
  if (ratings.length === 0) return { count: 0, average: null };
  const total = ratings.reduce((sum, rating) => sum + rating, 0);
  return { count: ratings.length, average: Math.round((total / ratings.length) * 10) / 10 };
}

/** 1-5, whole numbers. The only validator, called by the one writer - a
 *  rating of 4.7 or of 50 is a browser sending something the form cannot
 *  produce, so it is refused rather than clamped. */
export function isValidRating(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;
}

/** Trimmed, capped, and empty means "no words". The cap is generous for a
 *  real opinion and short enough that the public page cannot be used as
 *  hosting for somebody's essay. */
export function normaliseBody(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, 1500);
  return trimmed.length === 0 ? null : trimmed;
}

/** What gets published as the author. Falls back rather than failing: a
 *  Google account with no name is rare and not a reason to refuse somebody a
 *  review. */
export function normaliseAuthorName(value: unknown, fallback: string | null): string {
  const trimmed = typeof value === "string" ? value.trim().slice(0, 40) : "";
  if (trimmed.length > 0) return trimmed;
  const fallbackName = (fallback ?? "").trim().slice(0, 40);
  return fallbackName.length > 0 ? fallbackName : "A customer";
}

/** Every review for one agent, newest first - what the public page renders. */
export async function listReviews(
  d1: D1Database,
  params: { organizationId: string; agentName: string; limit?: number },
): Promise<ReviewRow[]> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({
      id: schema.agentReview.id,
      rating: schema.agentReview.rating,
      body: schema.agentReview.body,
      authorName: schema.agentReview.authorName,
      replyBody: schema.agentReview.replyBody,
      replyAt: schema.agentReview.replyAt,
      createdAt: schema.agentReview.createdAt,
      updatedAt: schema.agentReview.updatedAt,
    })
    .from(schema.agentReview)
    .where(
      and(
        eq(schema.agentReview.organizationId, params.organizationId),
        eq(schema.agentReview.agentName, params.agentName),
      ),
    )
    .orderBy(desc(schema.agentReview.updatedAt))
    .limit(params.limit ?? 50);
  return rows;
}

/** The headline number, without dragging every body text across the wire -
 *  the directory renders one of these per tile. */
export async function readReviewSummary(
  d1: D1Database,
  params: { organizationId: string; agentName: string },
): Promise<ReviewSummary> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({ rating: schema.agentReview.rating })
    .from(schema.agentReview)
    .where(
      and(
        eq(schema.agentReview.organizationId, params.organizationId),
        eq(schema.agentReview.agentName, params.agentName),
      ),
    );
  return summariseReviews(rows.map((row) => row.rating));
}

/**
 * Summaries for a whole page of the directory in ONE query.
 *
 * A read per tile would be a D1 round trip per card to draw one grid, which
 * is the shape that makes a directory slow the day it finally has listings on
 * it. Keyed by `<teamSlug>/<agentName>` - the pair that is already in every
 * listing's public URL - so a caller holding a `PublicListing` can look its
 * tile up without the listing type having to carry an internal organization
 * id around for one section's benefit.
 *
 * NO FILTER ON WHICH LISTINGS. Sixty is the directory's own cap and the
 * reviews table is small next to it; narrowing by a sixty-item IN clause
 * would be more SQL for less clarity, and the aggregation is the same either
 * way. Revisit when a single grid costs more than one query is worth.
 */
export async function readReviewSummaries(
  d1: D1Database,
): Promise<Map<string, ReviewSummary>> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({
      teamSlug: schema.organization.slug,
      agentName: schema.agentReview.agentName,
      rating: schema.agentReview.rating,
    })
    .from(schema.agentReview)
    .innerJoin(
      schema.organization,
      eq(schema.organization.id, schema.agentReview.organizationId),
    );
  const byKey = new Map<string, number[]>();
  for (const row of rows) {
    const key = `${row.teamSlug}/${row.agentName}`;
    const ratings = byKey.get(key);
    if (ratings) ratings.push(row.rating);
    else byKey.set(key, [row.rating]);
  }
  const summaries = new Map<string, ReviewSummary>();
  for (const [key, ratings] of byKey) summaries.set(key, summariseReviews(ratings));
  return summaries;
}

/** This person's own review of this agent, or null - what the form loads so
 *  editing is editing rather than a second attempt to post. */
export async function readOwnReview(
  d1: D1Database,
  params: { organizationId: string; agentName: string; endUserId: string },
): Promise<ReviewRow | null> {
  const db = drizzle(d1, { schema });
  const [row] = await db
    .select({
      id: schema.agentReview.id,
      rating: schema.agentReview.rating,
      body: schema.agentReview.body,
      authorName: schema.agentReview.authorName,
      replyBody: schema.agentReview.replyBody,
      replyAt: schema.agentReview.replyAt,
      createdAt: schema.agentReview.createdAt,
      updatedAt: schema.agentReview.updatedAt,
    })
    .from(schema.agentReview)
    .where(
      and(
        eq(schema.agentReview.organizationId, params.organizationId),
        eq(schema.agentReview.agentName, params.agentName),
        eq(schema.agentReview.endUserId, params.endUserId),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Write or replace one person's review.
 *
 * AN UPSERT ON THE UNIQUE INDEX, not a read-then-insert: two tabs both read
 * "none yet" and both insert, and the second one is either a duplicate
 * opinion or a crash on the constraint. `createdAt` is left alone by the
 * update branch, so the date on a review is when it was first written rather
 * than when it was last reworded.
 */
export async function upsertReview(
  d1: D1Database,
  params: {
    organizationId: string;
    agentName: string;
    endUserId: string;
    rating: number;
    body: string | null;
    authorName: string;
  },
): Promise<void> {
  const db = drizzle(d1, { schema });
  const now = new Date();
  await db
    .insert(schema.agentReview)
    .values({
      id: crypto.randomUUID(),
      organizationId: params.organizationId,
      agentName: params.agentName,
      endUserId: params.endUserId,
      rating: params.rating,
      body: params.body,
      authorName: params.authorName,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        schema.agentReview.organizationId,
        schema.agentReview.agentName,
        schema.agentReview.endUserId,
      ],
      set: {
        rating: params.rating,
        body: params.body,
        authorName: params.authorName,
        updatedAt: now,
      },
    });
}

/** Withdrawing an opinion, which has to be possible: a review is somebody's
 *  own words published under their own name, and "you may say it but never
 *  unsay it" is not a thing to build. */
export async function deleteOwnReview(
  d1: D1Database,
  params: { organizationId: string; agentName: string; endUserId: string },
): Promise<void> {
  const db = drizzle(d1, { schema });
  await db
    .delete(schema.agentReview)
    .where(
      and(
        eq(schema.agentReview.organizationId, params.organizationId),
        eq(schema.agentReview.agentName, params.agentName),
        eq(schema.agentReview.endUserId, params.endUserId),
      ),
    );
}

/**
 * The public page's read, by the slug that is in the URL.
 *
 * A JOIN RATHER THAN AN ORGANIZATION ID ON `PublicListing`. The listing type
 * is what the page renders from, and an internal organization id has no
 * business travelling in it just because one section needs a foreign key -
 * the id is not secret, but a field that exists for one caller's convenience
 * is a field the next person renders by accident.
 */
export async function listReviewsBySlug(
  d1: D1Database,
  params: { teamSlug: string; agentName: string; limit?: number },
): Promise<ReviewRow[]> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({
      id: schema.agentReview.id,
      rating: schema.agentReview.rating,
      body: schema.agentReview.body,
      authorName: schema.agentReview.authorName,
      replyBody: schema.agentReview.replyBody,
      replyAt: schema.agentReview.replyAt,
      createdAt: schema.agentReview.createdAt,
      updatedAt: schema.agentReview.updatedAt,
    })
    .from(schema.agentReview)
    .innerJoin(
      schema.organization,
      eq(schema.organization.id, schema.agentReview.organizationId),
    )
    .where(
      and(
        // Slugs are stored lowercase; one typed into a URL may not be. Only
        // ever compared, never interpolated.
        eq(schema.organization.slug, params.teamSlug.trim().toLowerCase()),
        eq(schema.agentReview.agentName, params.agentName),
      ),
    )
    .orderBy(desc(schema.agentReview.updatedAt))
    .limit(params.limit ?? 50);
  return rows;
}

/** Longest reply a builder may post. A reply is an answer, not an essay. */
export const REPLY_MAX_CHARS = 2000;

/**
 * The builder answers a review, in public, once (23 Sep 2026). Reviews are the
 * support channel for now, so this is how a customer's comment gets a reply
 * where they wrote it. Scoped to the builder's own organization and agent in
 * the WHERE clause, so an id from another team matches nothing. Returns the
 * reviewer's customer id, for the notification, or null when nothing matched.
 * An empty body removes the reply.
 */
export async function replyToReview(
  d1: D1Database,
  params: { organizationId: string; agentName: string; reviewId: string; body: string },
): Promise<string | null> {
  const body = params.body.trim().slice(0, REPLY_MAX_CHARS);
  const [row] = await drizzle(d1, { schema })
    .update(schema.agentReview)
    .set({ replyBody: body || null, replyAt: body ? new Date() : null })
    .where(
      and(
        eq(schema.agentReview.id, params.reviewId),
        eq(schema.agentReview.organizationId, params.organizationId),
        eq(schema.agentReview.agentName, params.agentName),
      ),
    )
    .returning({ endUserId: schema.agentReview.endUserId });
  return row?.endUserId ?? null;
}
