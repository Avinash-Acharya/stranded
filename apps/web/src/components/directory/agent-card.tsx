import Link from "next/link";
import { Plug, Receipt, Star } from "lucide-react";
import { Blobatar, agentSeed, teamSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import type { PublicListing } from "@/lib/listings";

// ONE AGENT, AS A TILE. Used by the directory grid and by the "More agents"
// row at the foot of a listing, so the thing a reader clicks away from looks
// exactly like the thing they clicked to get there.
//
// DELIBERATELY QUIET. The old version carried a bold title, a category badge,
// an operator line in mono small-caps, a description and an arrow - five
// competing weights on a 200px tile, which is why a grid of them read as
// noise rather than as a list. What is left is a plain title, two lines of
// what it does, and two facts a reader actually chooses on: who runs it and
// the smallest number they could pay.
//
// THE CATEGORY AND THE TOOLS CAME BACK (owner, 26 Sep 2026): the category as
// a label over the name, the services it reaches as one line under the blurb.
// Both are free text of any length, so both truncate to one line.

export type AgentCardData = Pick<
  PublicListing,
  "teamSlug" | "agentName" | "displayName" | "operatorName" | "summary" | "purpose" | "category"
> & {
  /** The services it reaches, by name, from the published disclosure. */
  tools: string[];
  /** "Free", "From $5/mo" - live from `agent_plan`, not the builder's prose.
   *  Null when they have declared no tiers. */
  priceLabel: string | null;
  /** The builder's own sentence about price. A fallback only: shown when
   *  there are no tiers to quote, never alongside a real number. */
  pricingNote: string | null;
  /** What this agent's own customers rated it, and how many said so. Null
   *  average means nobody has - drawn as nothing rather than as zero stars,
   *  because a new listing is not a bad one (`summariseReviews`). */
  rating: { average: number | null; count: number } | null;
};

/** Service names for a card, one each, from what the agent was published with. */
export function listingTools(listing: Pick<PublicListing, "disclosure">): string[] {
  return [...new Set(listing.disclosure?.connections.map((c) => c.label) ?? [])];
}

export function AgentCard({ listing }: { listing: AgentCardData }) {
  // Never `purpose`: it is the first line of the instructions, which are not
  // shown to customers (30 Sep 2026).
  const blurb = listing.summary;
  return (
    <Link
      href={`/${listing.teamSlug}/${listing.agentName}`}
      className="group flex flex-col rounded-lg border border-border bg-card p-5 transition-colors hover:border-border-strong"
    >
      {listing.category?.trim() && (
        <p className="mb-3 truncate font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          {listing.category}
        </p>
      )}
      <div className="flex items-center gap-2.5">
        <LiveBlobatar seed={agentSeed(listing.teamSlug, listing.agentName)} size={52} />
        <h3 className="min-w-0 truncate text-[15px] font-medium leading-snug tracking-tight text-foreground">
          {listing.displayName}
        </h3>
      </div>
      {blurb && (
        <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">
          {blurb}
        </p>
      )}
      {/* Pushes the facts to the bottom edge so a row of cards lines its
          metadata up even when one description is a line shorter. */}
      <div className="mt-4 flex-1" />
      <div className="space-y-1.5">
        {/* The operator's own blobatar where a generic person icon was: on a
            grid, "who runs this" is the fact a reader scans down, and the
            same face is beside their name on every listing they publish. */}
        {listing.tools.length > 0 && (
          <Fact icon={<Plug className="h-3.5 w-3.5" strokeWidth={1.5} />}>
            {listing.tools.join(" · ")}
          </Fact>
        )}
        <Fact icon={<Blobatar seed={teamSeed(listing.teamSlug)} size={22} />}>
          {listing.operatorName}
        </Fact>
        <Fact icon={<Receipt className="h-3.5 w-3.5" strokeWidth={1.5} />}>
          {listing.priceLabel ?? listing.pricingNote ?? "Pricing not stated"}
        </Fact>
        {/* Only once somebody has rated it. A row reading "no reviews yet" on
            every tile of a young directory is a grid that says the same
            nothing twenty times. */}
        {listing.rating?.average !== null && listing.rating !== null && (
          <Fact icon={<Star className="h-3.5 w-3.5" strokeWidth={1.5} />}>
            {listing.rating.average.toFixed(1)} from {listing.rating.count}{" "}
            {listing.rating.count === 1 ? "customer" : "customers"}
          </Fact>
        )}
      </div>
    </Link>
  );
}

function Fact({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-[12px] leading-snug text-muted-foreground">
      <span className="shrink-0" aria-hidden>
        {icon}
      </span>
      <span className="truncate">{children}</span>
    </p>
  );
}
