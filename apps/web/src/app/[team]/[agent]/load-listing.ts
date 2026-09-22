import { cache } from "react";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getPublishedListing, type PublicListing } from "@/lib/listings";
import { listPlansBySlug, type AgentPlan } from "@/lib/plans";
import { listReviewsBySlug, summariseReviews, type ReviewRow } from "@/lib/reviews";

// ONE READ PER REQUEST, NOT THREE.
//
// Three exported functions in this segment need the same listing and Next
// calls each of them separately: `generateMetadata`, `generateImageMetadata`
// and the page body itself. Without `cache()` that is three identical D1
// queries per visit, because React dedupes `fetch` and not an arbitrary async
// function.
//
// A MODULE OF ITS OWN so the social-card route can share the cache rather
// than keeping a fourth copy of the query. It only helps where the callers
// are in one request - the card's own PNG is fetched by a crawler in a
// separate request later and pays for its own read, which is unavoidable and
// is why that route caches its response at the edge instead.
//
// Request-scoped, so nothing is ever shared between two visitors.

export const loadListing = cache(
  async (team: string, agent: string): Promise<PublicListing | null> => {
    const { env } = await getCloudflareContext({ async: true });
    return getPublishedListing(env.DB, { teamSlug: team, agentName: agent });
  },
);

export const loadPlans = cache(async (team: string, agent: string): Promise<AgentPlan[]> => {
  const { env } = await getCloudflareContext({ async: true });
  return listPlansBySlug(env.DB, { teamSlug: team, agentName: agent }).catch(() => []);
});

/** What this agent's own customers said. Cached with the rest so the page
 *  body and anything else in the same request share one query; a failure
 *  degrades to "no reviews" rather than taking the listing down with it -
 *  the agent is still the thing somebody came to read about. */
export const loadReviews = cache(
  async (team: string, agent: string): Promise<{ reviews: ReviewRow[]; average: number | null; count: number }> => {
    const { env } = await getCloudflareContext({ async: true });
    const reviews = await listReviewsBySlug(env.DB, { teamSlug: team, agentName: agent }).catch(
      () => [] as ReviewRow[],
    );
    return { reviews, ...summariseReviews(reviews.map((review) => review.rating)) };
  },
);
