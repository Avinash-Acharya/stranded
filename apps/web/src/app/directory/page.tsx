import type { Metadata } from "next";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { DirectoryHeader } from "@/components/directory/directory-header";
import { Footer } from "@/components/landing/Footer";
import { CtaSection } from "@/components/landing/CtaSection";
import {
  DirectoryBrowser,
  type DirectoryEntry,
} from "@/components/directory/directory-browser";
import { listPublishedListings, type PublicListing } from "@/lib/listings";
import { SITE_SHARE_IMAGE } from "@/lib/share-copy";
import { listingTools } from "@/components/directory/agent-card";
import { listPlansForListings, planFromLabel, planListingKey } from "@/lib/plans";
import { readReviewSummaries } from "@/lib/reviews";

// The listing page (pivot doc §11, stage 1: *"Listing page live showing
// 'coming soon' — honest copy, no implied date"*).
//
// IT HAS TWO STATES, and the empty one is still the essay below. What changed
// on 17 Sep 2026 is that agents can be PUBLISHED - a builder writes the copy,
// records a real conversation, and presses a button (`agent_listing`) - so
// when there is something to browse, this browses it. When there is not, it
// says so in exactly the words it always did. Nothing here fakes a populated
// directory: the grid renders rows that exist or does not render.
//
// CUT TO THE GRID (owner, 26 Sep 2026): the hero, "What will be in it" and
// "How an agent gets in" are gone - the page opens on the agents, keeps the
// one honest band about customers, and closes on the landing page's close.
// The notes below describe the page before that and are kept for the why.
//
// REBUILT AS A BROWSE PAGE, not an essay with a grid in the middle (17 Sep
// 2026). The page is laid out in full-width bands separated by hairlines, the
// way a directory that expects to be skimmed is: a hero that says what this
// is, then the browse band - search, a category rail, a three-up grid - and
// only then the argument aimed at builders. The essay did not shrink and no
// sentence of it was softened; it moved below the thing people came for.
//
// NO `Reveal` ANYWHERE ON THIS PAGE NOW, and removing it is a correction
// rather than a restyling. `Reveal` renders `opacity: 0` on the server and
// waits for an IntersectionObserver, so every word it wrapped was hidden
// until JavaScript ran - which this page's own craft rule forbids ("no
// content hidden behind motion - every word is on screen with JS off") and
// which its header comment had claimed was already true. It was not: a
// full-page render of the old version is a hero and five blank bands.
//
// It matters more here than on the landing page. The listings are this
// page's content, they are what a crawler should find, and a directory that
// is blank until JavaScript runs is a directory that is blank.
//
// IT IS NOT A WAITING ROOM, IT IS THE BUILDER-RECRUITMENT PAGE. Stage 1's own
// instruction is "recruit builders who already have an audience", and the
// directory is the only surface where the marketplace argument can be made
// without the landing page having to carry it. So the visitor it is written
// for is a builder deciding whether to put an agent here - not a shopper, who
// has nothing to shop for yet and is told so in the first sentence.
//
// WHAT IT IS FORBIDDEN TO DO, all four from the doc itself:
//   - imply a date. §11 says "no implied date", so there is no quarter, no
//     season, no "soon" attached to a number. What it gives instead is the
//     *condition*: it opens when there is enough in it to be worth opening.
//   - promise demand. §6: "Effort split is 50-50, not 'we bring you demand'...
//     Do not promise demand that does not exist yet." The 50-50 paragraph says
//     so in the page's own words rather than being quietly omitted.
//   - lead with flat pricing. §5's do-not-lead list. Money appears once, near
//     the bottom, and as "what you keep" rather than as a price.
//   - name a competitor. Closed copy rule: categories, never names, never
//     their prices.
//
// AND ONE IT MUST DO. §11 stage 2 requires automatic listing to be "surfaced
// visibly at signup, not buried in terms". Nothing anywhere said it yet - the
// Terms do not mention listing at all. This page says how listing will work
// *before* it works that way, which is the version of that disclosure that can
// ship honestly today; the Terms clause and the signup line are stage-2 work
// and are the owner's call, not something to slip in underneath them.
//
// Craft rules are the landing page's (see "Landing page — closed copy
// decisions"): one glyph, a short title and one sentence per tile, at most two
// Marks in a section, and mono only on labels, never on a sentence.

// Rendered per request, not at build time. The grid below is a D1 read, and a
// prerendered directory is one that shows whatever was published the day we
// last deployed - which, for a page whose whole job is to be current, is worse
// than being slightly slower.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Directory — Stranded",
  description:
    "AI agents you sign in to and use from your own dashboard, each with your own private copy, run by the person who built it.",
  // Absolute via the root layout's `metadataBase`, same as a listing's. This
  // page is reachable at one address only, but the canonical is what stops a
  // crawler treating `?utm_source=...` on a shared link as a second copy of
  // it - which is the ordinary way a page ends up competing with itself.
  alternates: { canonical: "/directory" },
  openGraph: {
    type: "website",
    siteName: "Stranded",
    url: "/directory",
    title: "The Stranded directory",
    description:
      "AI agents you sign in to and use from your own dashboard, each one run by the person who built it.",
    // A page's own openGraph replaces the layout's whole object, image and all.
    images: [SITE_SHARE_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "The Stranded directory",
    description:
      "AI agents you sign in to and use from your own dashboard, each one run by the person who built it.",
    images: [SITE_SHARE_IMAGE],
  },
};

export default async function DirectoryPage() {
  const { env } = await getCloudflareContext({ async: true });
  // A failed read must not take the page down: everything below the grid is
  // static copy that is still worth showing, and "the directory is briefly
  // unreadable" should look like an empty directory, not like a 500.
  const listings = await listPublishedListings(env.DB).catch(() => [] as PublicListing[]);

  // One extra read for every price on the page. `pricingNote` is a sentence
  // the builder typed and may have forgotten to update; a tier is the number
  // they are actually charging. The note survives as the fallback for an
  // agent with no declared tiers at all.
  const plans = await listPlansForListings(env.DB, listings).catch(
    () => new Map<string, never[]>(),
  );

  // One query for the whole grid, keyed by the `<team>/<agent>` pair already
  // in each listing's URL. Degrades to no ratings rather than to a 500, the
  // same as the reads above it - a directory missing its stars is still a
  // directory.
  const ratings = await readReviewSummaries(env.DB).catch(
    () => new Map<string, { average: number | null; count: number }>(),
  );

  const entries: DirectoryEntry[] = listings.map((listing) => ({
    teamSlug: listing.teamSlug,
    agentName: listing.agentName,
    displayName: listing.displayName,
    operatorName: listing.operatorName,
    summary: listing.summary,
    purpose: listing.purpose,
    category: listing.category,
    tools: listingTools(listing),
    pricingNote: listing.pricingNote,
    priceLabel: planFromLabel(plans.get(planListingKey(listing.teamSlug, listing.agentName)) ?? []),
    rating: ratings.get(`${listing.teamSlug}/${listing.agentName}`) ?? null,
  }));


  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <DirectoryHeader />

      <main className="flex-grow bg-[var(--page-bg)]">
        {/* BROWSE -------------------------------------------------------- */}
        <section id="browse" className="px-6 py-14 md:px-12 md:py-20">
          <div className="mx-auto max-w-6xl">
            {entries.length > 0 ? (
              <DirectoryBrowser listings={entries} />
            ) : (
              /* The honest first sentence. A visitor who came here to browse
                 finds out in one line rather than after scrolling a page that
                 reads like a storefront. */
              <div className="max-w-2xl border-l-2 border-ink/15 pl-5">
                <h1 className="mb-3 text-lg font-medium tracking-tight">Browse agents</h1>
                <p className="mb-3 text-base leading-relaxed text-foreground/80">
                  There is nothing to browse yet. The directory opens when there are enough
                  agents in it to be worth opening &mdash; a near-empty list is worse than an
                  honest empty page, and we would rather you saw this one.
                </p>
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  No date, because we do not have one. It is a question of how many builders
                  ship something here, not of a launch we are counting down to.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* §6, said out loud. The single most tempting thing to leave off a
            page like this, which is exactly why it gets its own band. */}
        <section className="border-t border-border px-6 py-14 md:px-12 md:py-20">
          <div className="mx-auto max-w-6xl">
              <div className="max-w-3xl rounded-md border border-border bg-sunken p-6 md:p-8">
                <p className="mb-2 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                  The part most pages leave out
                </p>
                <p className="mb-3 text-base leading-relaxed text-foreground/90">
                  We are not promising you customers.
                </p>
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  The split is even: you build the agent and bring some of the audience, we
                  build the infrastructure it runs on and do our share of the marketing. A
                  builder arriving with no audience at all is not getting a growth channel
                  here &mdash; they are getting somewhere very good to
                  run an agent. Both are worth having. Only one of them is a promise we can
                  keep today.
                </p>
              </div>
          </div>
        </section>

        <CtaSection />
      </main>

      <Footer />
    </div>
  );
}
