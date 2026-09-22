import type { Metadata } from "next";
import Link from "next/link";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  ArrowDown,
  CalendarClock,
  HandCoins,
  KeyRound,
  ShieldCheck,
  Timer,
  UserRoundCheck,
} from "lucide-react";
import { DirectoryHeader } from "@/components/directory/directory-header";
import { Footer } from "@/components/landing/Footer";
import { Mark } from "@/components/landing/HarmonyComponents";
import {
  DirectoryBrowser,
  type DirectoryEntry,
} from "@/components/directory/directory-browser";
import { listPublishedListings, type PublicListing } from "@/lib/listings";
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
    "A directory of agents that run on a schedule, work for days, and pause for approval. Not open yet — here is what it will be, and how an agent gets into it.",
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
      "Agents that run on a schedule, work for days, and pause for approval - each one run by the person who built it.",
  },
};

// The four differentiators, in the doc's own order (§4's verified-gaps table).
// One glyph, two-to-four words, one sentence - the capability-tile rule.
const WHAT_RUNS_HERE = [
  {
    icon: CalendarClock,
    title: "Scheduled runs",
    body: "An agent that wakes on its own, on a cron, without anyone opening a chat window.",
  },
  {
    icon: Timer,
    title: "Multi-day work",
    body: "A run can stay alive for days, keeping its state, without costing anything while it waits.",
  },
  {
    icon: ShieldCheck,
    title: "Approval mid-run",
    body: "It can stop halfway, ask a person, and carry on from exactly where it paused.",
  },
  {
    icon: KeyRound,
    title: "The builder's own key",
    body: "Inference runs on the builder's model account at cost, with nothing added on top.",
  },
];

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
    pricingNote: listing.pricingNote,
    priceLabel: planFromLabel(plans.get(planListingKey(listing.teamSlug, listing.agentName)) ?? []),
    rating: ratings.get(`${listing.teamSlug}/${listing.agentName}`) ?? null,
  }));

  const open = entries.length > 0;

  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <DirectoryHeader />

      <main className="flex-grow bg-[var(--page-bg)]">
        {/* HERO ---------------------------------------------------------- */}
        {/* The top padding here used to be `pt-32 md:pt-44`, clearing a
            navbar that was `position: fixed` over the page. The header is in
            the document flow now, so that space is just space - and a hero
            that starts a third of the way down the first screen pushes the
            one button on it below the fold. */}
        <section className="px-6 pb-16 pt-16 md:px-12 md:pb-20 md:pt-24">
          <div className="mx-auto max-w-2xl text-center">
            <p className="mb-3 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
              {/* The eyebrow tells the truth about which of this page's two
                  states you are looking at, so a visitor never reads "not open
                  yet" directly above a grid of things to open. */}
              Directory {open ? "· early" : "· not open yet"}
            </p>
            <h1 className="mb-5 text-4xl font-thin uppercase tracking-tight md:text-6xl">
              Agents that <span className="italic font-normal">work</span>
              <br />
              while you don&rsquo;t
            </h1>
            {/* §5's positioning line, verbatim. It is the one sentence in the
                strategy doc that is closed, and this page is the first surface
                to actually say it. */}
            <p className="mx-auto max-w-lg text-base leading-relaxed text-muted-foreground">
              A directory of agents that <Mark>run on a schedule</Mark>, work for days, and{" "}
              <Mark>pause for your approval</Mark>.
            </p>
            {open && (
              <a
                href="#browse"
                className="mt-8 inline-flex items-center gap-2 rounded-md border border-border bg-card px-5 py-2.5 font-mono text-[11px] uppercase tracking-widest text-foreground transition-colors hover:border-border-strong"
              >
                Browse {entries.length} {entries.length === 1 ? "agent" : "agents"}
                <ArrowDown className="h-3.5 w-3.5" aria-hidden />
              </a>
            )}
          </div>
        </section>

        {/* BROWSE -------------------------------------------------------- */}
        {/* `scroll-mt` because the header above is sticky: without it the
            "Browse N agents" jump puts the first row of cards underneath it. */}
        <section
          id="browse"
          className="scroll-mt-16 border-t border-border px-6 py-14 md:px-12 md:py-20"
        >
          <div className="mx-auto max-w-6xl">
            {open ? (
              <DirectoryBrowser listings={entries} />
            ) : (
              /* The honest first sentence. A visitor who came here to browse
                 finds out in one line rather than after scrolling a page that
                 reads like a storefront. */
              <div className="max-w-2xl border-l-2 border-ink/15 pl-5">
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

        {/* WHAT WILL BE IN IT -------------------------------------------- */}
        <section className="border-t border-border px-6 py-14 md:px-12 md:py-20">
          <div className="mx-auto max-w-6xl">
              <h2 className="mb-2 text-2xl font-thin uppercase tracking-tight md:text-3xl">
                What will be in it
              </h2>
              <p className="mb-8 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
                Not chatbots. The agents built here do four things that a conversation window
                cannot.
              </p>
              <div className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
                {WHAT_RUNS_HERE.map(({ icon: Icon, title, body }) => (
                  <div key={title} className="bg-[var(--page-bg)] p-6">
                    <Icon className="mb-4 h-5 w-5 text-muted-foreground" strokeWidth={1.5} />
                    <p className="mb-1.5 font-mono text-xs font-bold uppercase tracking-widest">
                      {title}
                    </p>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">{body}</p>
                  </div>
                ))}
              </div>
          </div>
        </section>

        {/* HOW AN AGENT GETS IN ------------------------------------------ */}
        <section className="border-t border-border px-6 py-14 md:px-12 md:py-20">
          <div className="mx-auto max-w-6xl">
              <h2 className="mb-2 text-2xl font-thin uppercase tracking-tight md:text-3xl">
                How an agent gets in
              </h2>
              <p className="mb-8 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
                By being built here. There is no application and no review queue.
              </p>

              <div className="max-w-3xl space-y-6">
                {/* The disclosure §11 stage 2 asks for, made before it applies
                    rather than after. "Told first" is a commitment this page
                    can keep; an opt-out would be inventing product on the
                    owner's behalf, so it is not claimed. */}
                <div className="flex gap-4">
                  <UserRoundCheck
                    className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"
                    strokeWidth={1.5}
                  />
                  <p className="text-[13px] leading-relaxed text-foreground/80">
                    <span className="font-medium text-foreground">
                      Agents hosted on Stranded are what fill it.
                    </span>{" "}
                    That is the plan, and it is written here rather than in the terms so you
                    read it before you build something. Nothing of yours appears in a public
                    directory without you being told first.
                  </p>
                </div>

                <div className="flex gap-4">
                  <HandCoins
                    className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"
                    strokeWidth={1.5}
                  />
                  <p className="text-[13px] leading-relaxed text-foreground/80">
                    <span className="font-medium text-foreground">You keep all of it.</span>{" "}
                    Stranded takes no cut of what you charge. You connect your own payment
                    processor &mdash; your account, your prices, your money. That is ten
                    minutes of setup, not zero.
                  </p>
                </div>

                <div className="flex gap-4">
                  <ShieldCheck
                    className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"
                    strokeWidth={1.5}
                  />
                  <p className="text-[13px] leading-relaxed text-foreground/80">
                    <span className="font-medium text-foreground">
                      Your users stay your users&rsquo; own.
                    </span>{" "}
                    People who use your agent sign in through Stranded, and we hold that
                    relationship &mdash; which means we hold their tokens and their data, not
                    you. You can export your agent and its knowledge base whenever you like.
                    You cannot export the people.
                  </p>
                </div>
              </div>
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
                  build the infrastructure it runs on and do our share of the marketing once
                  the directory is live. A builder arriving with no audience at all is not
                  getting a growth channel here &mdash; they are getting somewhere very good to
                  run an agent. Both are worth having. Only one of them is a promise we can
                  keep today.
                </p>
              </div>
          </div>
        </section>

        {/* BUILD ONE NOW -------------------------------------------------- */}
        <section className="border-t border-border px-6 py-16 md:px-12 md:py-24">
          <div className="mx-auto max-w-2xl text-center">
              <h2 className="mb-3 text-2xl font-thin uppercase tracking-tight md:text-3xl">
                Build one now
              </h2>
              <p className="mx-auto mb-8 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
                The harness is finished and running &mdash; schedules, long runs, approvals,
                your own model key, your own MCP servers. Hosting is free while we are working
                out whether this is worth paying for. When that changes you will hear it from
                us, with notice, and not on a renewal screen.
              </p>
              <div className="flex flex-col items-center gap-5 sm:flex-row sm:justify-center sm:gap-8">
                <Link href="/signup">
                  <span className="block border border-ink bg-ink px-8 py-3.5 text-center font-mono text-xs font-bold uppercase tracking-widest text-paper transition-colors duration-200 hover:bg-transparent hover:text-ink">
                    Start building
                  </span>
                </Link>
                <Link
                  href="/contact"
                  className="font-mono text-xs uppercase tracking-[0.15em] text-ink/60 transition-colors duration-200 hover:text-ink"
                >
                  Ask us something first
                </Link>
              </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
