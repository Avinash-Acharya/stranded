import type { MetadataRoute } from "next";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { LEGAL_CONFIG } from "@/lib/legal-config";
import { listPublishedPosts } from "@/lib/blog";
import { listListingSitemapEntries } from "@/lib/listings";
import { DIRECTORY_LINKED } from "@/lib/features";

// THE SITEMAP (17 Sep 2026). Until this existed, the only way a crawler could
// find an agent's public page was by following a link from `/directory` - and
// the directory is itself linked from one place, the public navbar. A listing
// was therefore three hops from the front door with nothing pointing at it,
// which is the same as not being indexed.
//
// WHAT GOES IN IT, AND THE RULE THE LIST FOLLOWS: a sitemap is an assertion
// that these addresses are worth fetching and are the same page for
// everybody. That rules out every authenticated route in the product, not as
// an oversight but because a crawler following `/agents` or `/dashboard` is
// served the login page - so listing them would be advertising a page nobody
// can read, and would spend crawl budget doing it. `/login` is left out for
// the same reason in reverse: it resolves for a stranger, but it is not a
// page anybody should arrive at from a search result.
//
// DYNAMIC, NOT BUILT. The listings come from D1 and change whenever a builder
// presses publish, so a sitemap frozen at build time would be wrong from the
// first publish after a deploy - and this app deploys by hand, which could be
// weeks. `force-dynamic` costs one indexed query per crawl.
//
// A FAILED READ IS THE STATIC PAGES, NOT A 500. A sitemap that errors teaches
// a crawler to stop asking; one that is temporarily short of its listings is
// re-read on the next visit and loses nothing permanent.

export const dynamic = "force-dynamic";

/** The public surface, in the order somebody would meet it. `changeFrequency`
 *  and `priority` are hints every major crawler now ignores, so they are set
 *  where they are honest and never used to argue a page is more important
 *  than it is. */
const STATIC_ROUTES: { path: string; changeFrequency: "daily" | "weekly" | "monthly" }[] = [
  { path: "/", changeFrequency: "weekly" },
  ...(DIRECTORY_LINKED ? [{ path: "/directory", changeFrequency: "daily" as const }] : []),
  { path: "/docs", changeFrequency: "monthly" },
  { path: "/faq", changeFrequency: "monthly" },
  { path: "/blog", changeFrequency: "weekly" },
  { path: "/signup", changeFrequency: "monthly" },
  { path: "/contact", changeFrequency: "monthly" },
  { path: "/privacy", changeFrequency: "monthly" },
  { path: "/terms", changeFrequency: "monthly" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = LEGAL_CONFIG.siteUrl;
  const now = new Date();

  // No lastModified on these: stamping "now" on every crawl told crawlers
  // every page changed every time, which teaches them to ignore the field
  // for the listings and posts, where it is true.
  const entries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: `${base}${route.path}`,
    changeFrequency: route.changeFrequency,
  }));

  const listings = await (async () => {
    try {
      const { env } = await getCloudflareContext({ async: true });
      return await listListingSitemapEntries(env.DB);
    } catch {
      return [];
    }
  })();

  // Posts, on the same terms as listings: read where they live, and a
  // failure is a shorter sitemap rather than a broken one.
  const posts = await (async () => {
    try {
      const { env } = await getCloudflareContext({ async: true });
      return await listPublishedPosts(env.DB);
    } catch {
      return [];
    }
  })();

  for (const post of posts) {
    entries.push({
      url: `${base}/blog/${encodeURIComponent(post.slug)}`,
      lastModified: post.publishedAt ?? now,
      changeFrequency: "monthly",
    });
  }

  for (const listing of listings) {
    entries.push({
      // Encoded per segment rather than by pasting the pair into a template:
      // a slug or an agent name with a character that needs escaping would
      // otherwise emit a URL that is not the one the page lives at.
      url: `${base}/${encodeURIComponent(listing.teamSlug)}/${encodeURIComponent(listing.agentName)}`,
      lastModified: listing.lastModified,
      changeFrequency: "weekly",
    });
  }

  return entries;
}
