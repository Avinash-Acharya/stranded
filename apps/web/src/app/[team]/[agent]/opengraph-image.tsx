import { ImageResponse } from "next/og";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getPublishedListing } from "@/lib/listings";
import { listPlansBySlug, planFromLabel } from "@/lib/plans";
import { listReviewsBySlug, summariseReviews } from "@/lib/reviews";
import { connectionLabels } from "@/lib/share-copy";
import { agentSeed } from "@/components/ui/blobatar";
import { loadListing, requestOrigin } from "./load-listing";
import { ListingCard } from "./listing-card";

// THE CARD A SHARED LISTING LINK UNFURLS INTO (17 Sep 2026).
//
// Until this existed, every agent on the product shared one image - the
// site-wide `/og.png`, which says what Stranded is. Pasting a link to
// somebody's agent into Slack therefore advertised the substrate rather than
// the thing being recommended, and two different agents were visually the
// same link. This card names the agent, says who runs it, and what it costs.
//
// WHY THIS ONE IS GENERATED PER REQUEST WHEN `/og.png` IS NOT. The static one
// is byte-identical every time, so rendering it per request would put satori
// and a resvg WASM blob on the Worker to produce a file that could have been
// committed - see `scripts/generate-og.mjs`. That argument does not transfer:
// this image differs for every listing and changes whenever a builder edits
// their summary or their price. The alternative is rendering at publish time
// and storing the PNG, which needs a bucket, an invalidation story and a
// backfill for every listing that already exists. This is the same picture
// for one D1 read.
//
// `runtime = "nodejs"` IS LOAD-BEARING, AND WAS FOUND BY TRYING IT. Under
// `runtime = "edge"` this route builds cleanly and then answers 500 at run
// time - `TypeError: Cannot read properties of undefined (reading 'default')`
// from inside @vercel/og, which is its WASM module import failing to resolve
// on workerd. Verified against a real `opennextjs-cloudflare preview` server
// rather than reasoned about. Do not "simplify" it back to edge.
//
// THE FONTS ARE OUR OWN ASSETS, FETCHED FROM OUR OWN ORIGIN. satori reads
// woff and not woff2, and a Worker has no filesystem, so the four faces this
// card uses are committed under `public/og-fonts/` and read through the
// ASSETS binding. Not over HTTP to our own host: a Worker's fetch to its own
// custom domain never reaches its assets, so every card rendered in satori's
// fallback face from the day this shipped until 27 Sep 2026 - no Caveat, no
// mono, no semibold, and nothing failed loudly. Our own assets on purpose: a
// crawler waiting on this image must never be waiting on Google Fonts. If a
// face cannot be read the card still renders in the fallback - a plainer
// picture beats no picture, and a crawler that gets nothing caches the nothing.

export const runtime = "nodejs";
// AND IT MUST BE DYNAMIC, for the same reason the page is: every field on
// this card comes out of D1 and changes when a builder edits their listing.
// Next will otherwise try to render it at build time the moment
// `generateImageMetadata` exists below - which fails outright, because the
// font fetch reads `headers()` to find its own origin. Observed as a 500 on
// every card ("couldn't be rendered statically because it used `headers`"),
// not deduced.
export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * ONE IMAGE, WITH AN ALT THAT NAMES THE AGENT.
 *
 * `generateImageMetadata` rather than a static `alt` export, and the whole
 * point of it is that one string. The alt is what a screen reader announces
 * on X and what Slack puts under the card, so a constant "An agent on
 * Stranded" describes every agent in the product equally badly. This is the
 * documented way to make it depend on the route.
 *
 * It costs no extra query: it runs in the same request as the page's own
 * `generateMetadata`, and both go through the request-scoped cache in
 * `./load-listing`. A failed read falls back to the generic string rather
 * than throwing - an alt is not worth a 500.
 */
export async function generateImageMetadata({
  params,
}: {
  params: Promise<{ team: string; agent: string }>;
}) {
  const raw = await params;
  const listing = await loadListing(
    decodeURIComponent(raw.team),
    decodeURIComponent(raw.agent),
  ).catch(() => null);
  return [
    {
      id: "card",
      size,
      contentType,
      alt: listing
        ? `${listing.displayName}, an agent run by ${listing.operatorName} on Stranded`
        : "An agent on Stranded",
    },
  ];
}

async function loadFont(base: string, file: string): Promise<ArrayBuffer | null> {
  try {
    const url = `${base}/og-fonts/${file}`;
    // No ASSETS under `next dev`, where a plain fetch to localhost does work.
    const assets = (await getCloudflareContext({ async: true }).catch(() => null))?.env.ASSETS;
    const res = assets ? await assets.fetch(url) : await fetch(url);
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

export default async function Image({
  params,
}: {
  params: Promise<{ team: string; agent: string }>;
  /** `generateImageMetadata` declares exactly one id, so nothing here
   *  branches on it. */
  id: string;
}) {
  const raw = await params;
  const team = decodeURIComponent(raw.team);
  const agent = decodeURIComponent(raw.agent);

  // Unpublished reads as absent here exactly as it does on the page itself.
  // A draft has no card, and a crawler asking for one learns nothing about
  // whether the agent exists.
  const listing = await (async () => {
    try {
      const { env } = await getCloudflareContext({ async: true });
      return await getPublishedListing(env.DB, { teamSlug: team, agentName: agent });
    } catch {
      return null;
    }
  })();

  // The price is read live, the same rule the page and the directory follow:
  // a stale number in a link preview is still a number somebody acts on.
  const priceLabel = listing
    ? await (async () => {
        try {
          const { env } = await getCloudflareContext({ async: true });
          const plans = await listPlansBySlug(env.DB, { teamSlug: team, agentName: agent });
          return planFromLabel(plans);
        } catch {
          return null;
        }
      })()
    : null;

  // Stars only when somebody has actually left one - "no reviews" is not a
  // detail worth a slot on a card.
  const reviews = listing
    ? await (async () => {
        try {
          const { env } = await getCloudflareContext({ async: true });
          const rows = await listReviewsBySlug(env.DB, { teamSlug: team, agentName: agent });
          return summariseReviews(rows.map((row) => row.rating));
        } catch {
          return null;
        }
      })()
    : null;

  const base = await requestOrigin();
  const faces = [
    ["Inter", "inter-400.woff", 400],
    ["Inter", "inter-600.woff", 600],
    ["JetBrains Mono", "mono-700.woff", 700],
    ["Caveat", "caveat-700.woff", 700],
  ] as const;
  const fonts = (
    await Promise.all(
      faces.map(async ([name, file, weight]) => {
        const data = await loadFont(base, file);
        return data && { name, data, weight, style: "normal" as const };
      }),
    )
  ).filter((font): font is Exclude<typeof font, null> => Boolean(font));

  // NOTHING PUBLISHED, NOTHING PERSONALISED - and that is a rule about abuse
  // rather than about tidiness.
  //
  // This first read the agent name out of the URL when the listing was
  // missing, which seemed harmless: the worst case looked like a card
  // saying "nothing" for a typo. It is not harmless. The name is a path
  // segment anybody can choose, so it made this route a way to render
  // ARBITRARY TEXT, in our typeface, under our wordmark, at an address on
  // our own domain - which is a phishing image generator with extra steps.
  // Caught by fetching `/nobody/nothing/opengraph-image/card` against the
  // deployed preview and reading what came back.
  //
  // So every string on this card now comes from a row a builder published,
  // and an unpublished address gets the generic one. Same answer the page
  // itself gives a stranger, for the same reason.
  const title = listing?.displayName ?? "Stranded";
  const operator = listing?.operatorName ?? null;
  const blurb =
    listing?.summary ??
    listing?.purpose ??
    (listing ? null : "AI agents you sign in to and use from your own dashboard.");
  // THE DETAILS ROW (25 Sep 2026): what it works with, how it is rated and
  // whether it runs on its own - the questions somebody scrolling past a link
  // asks before they click. Every one is read off the published listing.
  const labels = listing ? connectionLabels(listing).slice(0, 3) : [];
  const facts = [
    labels.length > 0 ? `Works with ${labels.join(", ")}` : null,
    reviews && reviews.count > 0 && reviews.average !== null
      ? `★ ${reviews.average.toFixed(1)} · ${reviews.count} ${reviews.count === 1 ? "review" : "reviews"}`
      : null,
    listing?.disclosure?.schedules.length ? "Runs on a schedule" : null,
    listing ? "Your own dashboard" : null,
  ].filter((x): x is string => Boolean(x));
  const address = listing ? `${new URL(base).host}/${team}/${agent}` : null;

  return new ImageResponse(
    (
      <ListingCard
        title={title}
        operator={operator}
        blurb={blurb}
        facts={facts}
        category={listing?.category ?? null}
        price={priceLabel}
        address={address}
        // A blobatar is a hash of its seed and carries no text, so the URL's
        // own names are safe here even for an address nobody published - see
        // the rule above. The generic card gets a fixed creature.
        seed={listing ? agentSeed(team, agent) : "stranded:directory"}
      />
    ),
    {
      ...size,
      fonts: fonts.length > 0 ? fonts : undefined,
      headers: {
        // Crawlers re-fetch this on every unfurl and several give up on a
        // slow answer. A day at the edge turns all but the first into a cache
        // hit, and a builder editing their listing still sees the new card
        // within that day rather than never.
        "cache-control": "public, max-age=3600, s-maxage=86400",
      },
    },
  );
}
