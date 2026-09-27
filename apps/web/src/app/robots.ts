import type { MetadataRoute } from "next";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { LEGAL_CONFIG } from "@/lib/legal-config";
import { PRIVATE_PREFIXES } from "@/lib/public-paths";

// WHAT A CRAWLER MAY FETCH (17 Sep 2026), and the sitemap that tells it where
// to start. Before this there was neither, which does not mean "crawl
// everything" so much as "spend the budget on whatever you stumble into" -
// and most of what a crawler stumbles into here is a login page.
//
// THE DISALLOW LIST IS EVERY AUTHENTICATED PREFIX, and it is written out one
// by one rather than expressed as "everything except the public pages",
// because robots.txt has no such rule and faking one with `Allow:` overrides
// is how a public page ends up excluded by a pattern nobody re-read. The cost
// of this shape is that a route added later is crawlable by default. That is
// the right default for a product whose public surface is the one that
// matters and whose private surface answers 401 anyway - robots.txt is a
// crawl-budget instrument, never a security boundary, and nothing here is
// relied on to keep anybody out. The gate is the session check on the route.
//
// `/<team>/<agent>` IS DELIBERATELY NOT LISTED and must never be. It is a
// two-segment path at the root of the site, so any prefix added here is one
// character away from silently hiding every listing belonging to a team whose
// slug starts the same way. Every entry below therefore names a first segment
// that is already taken by a real route and so cannot be a team slug.

// PREVIEW IS NEVER CRAWLED (25 Sep 2026). preview.stranded.page served the
// same Allow-all file as production, so a crawler could index a second copy
// of every public page on a host full of test data. Anything that is not
// ENVIRONMENT=production refuses everything; unset counts as not production.
export const dynamic = "force-dynamic";

// AI CRAWLERS ARE NAMED, NOT LEFT TO `*` (27 Sep 2026). They are already
// allowed by the wildcard, but naming them in the same group puts the answer
// on the page in words a crawler operator greps for - and a bot that finds
// its own name uses THAT group and ignores `*`, so they share one group and
// one disallow list rather than each getting a bare `Allow: /` that would
// open the app's private prefixes to them. robots.txt is only half of it:
// Cloudflare's AI Crawl Control blocks some of these at the edge before the
// Worker runs, and that is a dashboard setting, not this file.
const AI_CRAWLERS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "Claude-SearchBot",
  "Claude-User",
  "ClaudeBot",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
];

export default async function robots(): Promise<MetadataRoute.Robots> {
  const environment = await getCloudflareContext({ async: true })
    .then(({ env }) => env.ENVIRONMENT)
    .catch(() => undefined);
  if (environment !== "production") {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }
  return {
    rules: [
      {
        userAgent: ["*", ...AI_CRAWLERS],
        allow: "/",
        // Kept with the analytics exclusions in one list; see that file.
        disallow: [...PRIVATE_PREFIXES],
      },
    ],
    sitemap: `${LEGAL_CONFIG.siteUrl}/sitemap.xml`,
    host: LEGAL_CONFIG.siteUrl,
  };
}
