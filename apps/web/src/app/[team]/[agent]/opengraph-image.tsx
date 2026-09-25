import { ImageResponse } from "next/og";
import { blobatar } from "blobatar/blob";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getPublishedListing } from "@/lib/listings";
import { listPlansBySlug, planFromLabel } from "@/lib/plans";
import { listReviewsBySlug, summariseReviews } from "@/lib/reviews";
import { connectionLabels } from "@/lib/share-copy";
import { agentSeed } from "@/components/ui/blobatar";
import { loadListing, requestOrigin } from "./load-listing";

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
// woff and not woff2, and a Worker has no filesystem, so the two faces this
// card uses are committed under `public/og-fonts/` and fetched over whatever
// host served the request. Same-origin on purpose: a crawler waiting on this
// image must never be waiting on Google Fonts. If a face cannot be fetched
// the card still renders in satori's fallback - a plainer picture beats no
// picture, and a crawler that gets nothing caches the nothing.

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
    const res = await fetch(`${base}/og-fonts/${file}`);
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

/** Cut to a whole word at or under `max` characters, with an ellipsis only
 *  when something was actually removed. Satori has no line-clamp, so the
 *  clamp has to be on the string. */
function clamp(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  const kept = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${kept.trimEnd()}…`;
}

/**
 * THE AGENT'S FACE, AS A BASE64 SVG DATA URI (22 Sep 2026).
 *
 * The card named the agent and said what it cost, but two agents unfurled
 * into two pieces of the same grey typography - and the face is the one
 * thing on this product that already tells them apart at a glance, in the
 * sidebar, on the directory grid and at the top of the listing itself. A
 * link preview that drops it is the only place the agent appears without it.
 *
 * `blobatar/blob` RATHER THAN `blobatar/uri`, which every other call site
 * uses. `blobatarUri` percent-encodes, and satori's data-URI reader is only
 * dependable on the base64 form - so the markup is taken raw here and
 * encoded the way satori wants. Same seed as everywhere else
 * (`agentSeed`), so this is the same creature the page draws, not a second
 * one that happens to look similar.
 *
 * Rendered from the TEAM SLUG AND AGENT NAME IN THE URL even though nothing
 * else on this card may come from there - and that is not a hole in the rule
 * above. A blobatar is a hash of its seed: it carries no text, so there is
 * no arbitrary string to render, and it is only ever drawn on a card that a
 * published listing already filled in.
 */
function faceUri(teamSlug: string, agentName: string): string {
  const svg = blobatar(agentSeed(teamSlug, agentName), { size: 512 });
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf-8").toString("base64")}`;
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
  const [sans, mono] = await Promise.all([
    loadFont(base, "inter-400.woff"),
    loadFont(base, "mono-700.woff"),
  ]);
  const fonts = [
    sans && { name: "Inter", data: sans, weight: 400 as const, style: "normal" as const },
    mono && {
      name: "JetBrains Mono",
      data: mono,
      weight: 700 as const,
      style: "normal" as const,
    },
  ].filter((font): font is Exclude<typeof font, null | false | undefined> => Boolean(font));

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
    (listing ? null : "A directory of agents that run on a schedule, work for days, and pause for your approval.");
  const footer = [listing?.category, priceLabel].filter((x): x is string => Boolean(x));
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
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          // The product's own light tokens, written out because there is no
          // stylesheet here to read them from: --page-bg and --ink.
          backgroundColor: "#f4f4f4",
          color: "#000000",
          fontFamily: "Inter",
          padding: "60px 72px",
        }}
      >
        {/* The publisher's mark, small and at the top - exactly where the
            listing page itself puts it. The agent's name is this card's
            title; ours is the line saying who is holding the coats. */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontFamily: "JetBrains Mono",
            fontSize: 19,
            letterSpacing: 4,
            color: "#525252",
          }}
        >
          <div style={{ display: "flex" }}>STRANDED</div>
          <div style={{ display: "flex" }}>{listing ? "AI AGENT" : "DIRECTORY"}</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 56 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              fontSize: title.length > 26 ? 60 : 78,
              lineHeight: 1.04,
              letterSpacing: -2,
            }}
          >
            {clamp(title, 60)}
          </div>
          {operator && (
            <div style={{ display: "flex", marginTop: 16, fontSize: 30, color: "#525252" }}>
              by {clamp(operator, 48)}
            </div>
          )}
          {blurb && (
            <div
              style={{
                display: "flex",
                marginTop: 26,
                maxWidth: 620,
                fontSize: 27,
                lineHeight: 1.45,
                color: "#3d3d3d",
              }}
            >
              {clamp(blurb, 120)}
            </div>
          )}
          {facts.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 30 }}>
              {facts.map((fact) => (
                <div
                  key={fact}
                  style={{
                    display: "flex",
                    padding: "8px 16px",
                    border: "1.5px solid #c7c7c7",
                    borderRadius: 8,
                    fontSize: 22,
                    color: "#262626",
                  }}
                >
                  {fact}
                </div>
              ))}
            </div>
          )}
        </div>
          {listing && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={faceUri(team, agent)} width={260} height={260} alt="" />
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            borderTop: "2px solid #000000",
            paddingTop: 20,
            fontFamily: "JetBrains Mono",
            fontSize: 21,
            letterSpacing: 2,
          }}
        >
          {footer.length > 0 ? (
            footer.map((item, i) => (
              <div key={item} style={{ display: "flex", gap: 14 }}>
                {i > 0 && <div style={{ display: "flex", color: "#a3a3a3" }}>/</div>}
                <div style={{ display: "flex" }}>{item.toUpperCase()}</div>
              </div>
            ))
          ) : (
            <div style={{ display: "flex" }}>STRANDED.PAGE</div>
          )}
          {address && (
            <div style={{ display: "flex", marginLeft: "auto", fontSize: 18, letterSpacing: 0, color: "#737373" }}>
              {clamp(address, 52)}
            </div>
          )}
        </div>
      </div>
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
