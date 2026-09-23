import { LEGAL_CONFIG } from "@/lib/legal-config";
import type { AgentPlan } from "@/lib/plans";
import type { PublicListing } from "@/lib/listings";

// STRUCTURED DATA FOR ONE LISTING (17 Sep 2026) - the difference between a
// search result that is a blue link and one that carries the operator's name
// and the price under it.
//
// TWO GRAPHS, BOTH SMALL. `SoftwareApplication` says what the thing is, who
// publishes it and what it costs; `BreadcrumbList` says the page sits under
// the directory, which is what puts "Stranded > Directory > <agent>" in the
// result instead of a bare URL. Anything larger than that is an invitation to
// make a claim the page does not back up.
//
// **EVERY FIELD IS SOMETHING THE PAGE ALSO SHOWS.** That is not a style
// preference, it is the rule search engines enforce: markup describing
// content a reader cannot see is a manual action, not a ranking boost. So
// there is no rating (nobody has rated anything), no review count, no
// `aggregateRating` stub with zeroes in it, and the offers are the same tiers
// rendered in the pricing band - read live from `agent_plan`, like the band.
//
// **PRICES ARE MINOR UNITS EVERYWHERE ELSE AND MAJOR UNITS HERE.** Schema.org
// `price` is a decimal in the currency's own units, so a 500-cent tier is
// "5.00". Getting this wrong does not fail a validator - it publishes a price
// a hundred times too big, which is the one error on this page worth being
// careful about.
//
// A FREE TIER IS STILL AN OFFER, at price 0. Omitting it would make the
// cheapest visible price the first paid one, on an agent whose whole pitch may
// be that you can start without paying.

/** Minor units to the decimal string schema.org wants. Two places for the
 *  currencies this product sees; a zero-decimal currency (JPY, KRW) would be
 *  wrong here, and is worth fixing when the first one is actually offered
 *  rather than guessed at now. */
function majorUnits(minor: number): string {
  return (minor / 100).toFixed(2);
}

export function ListingJsonLd({
  listing,
  plans,
}: {
  listing: PublicListing;
  plans: AgentPlan[];
}) {
  const url = `${LEGAL_CONFIG.siteUrl}/${encodeURIComponent(listing.teamSlug)}/${encodeURIComponent(listing.agentName)}`;
  const description =
    listing.summary ??
    listing.purpose ??
    `${listing.displayName}, an agent run by ${listing.operatorName}.`;

  const offers = plans.map((plan) => ({
    "@type": "Offer",
    name: plan.name,
    price: majorUnits(plan.priceAmount),
    priceCurrency: plan.currency.toUpperCase(),
    // The operator sells this, not us. Stranded is never in the money flow,
    // and a graph that named us as the seller would say in machine-readable
    // form the opposite of what the page says in English.
    seller: { "@type": "Organization", name: listing.operatorName },
    url,
  }));

  const graph: Record<string, unknown>[] = [
    {
      "@type": "SoftwareApplication",
      "@id": `${url}#agent`,
      name: listing.displayName,
      description,
      url,
      applicationCategory: "BusinessApplication",
      // It runs on our servers and is reached in a browser. Naming an OS
      // would be a claim about something that is not installed anywhere.
      operatingSystem: "Web",
      author: { "@type": "Organization", name: listing.operatorName },
      provider: { "@type": "Organization", name: "Stranded", url: LEGAL_CONFIG.siteUrl },
      ...(listing.category ? { applicationSubCategory: listing.category } : {}),
      ...(listing.publishedAt ? { datePublished: listing.publishedAt } : {}),
      ...(offers.length > 0 ? { offers } : {}),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Directory",
          item: `${LEGAL_CONFIG.siteUrl}/directory`,
        },
        { "@type": "ListItem", position: 2, name: listing.displayName, item: url },
      ],
    },
  ];

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: serializeJsonLd({ "@context": "https://schema.org", "@graph": graph }),
      }}
    />
  );
}

/**
 * JSON for a `<script>` body. Every string in it comes from a builder (name,
 * description, plan names), and `</script>` inside a JSON string literal
 * still closes the tag - so `<` is written as the six characters `\u003c`.
 *
 * The replacement MUST be the escaped backslash form. Until 23 Sep 2026 it
 * was the one-backslash form, which JavaScript reads as `<` itself: the
 * replace swapped `<` for `<`, and every public listing page was a
 * stored-XSS sink for whoever wrote its description. Pinned by
 * `listing-jsonld.test.ts`.
 */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
