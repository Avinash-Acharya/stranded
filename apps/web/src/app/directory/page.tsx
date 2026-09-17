import type { Metadata } from "next";
import Link from "next/link";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { ArrowRight, CalendarClock, HandCoins, KeyRound, ShieldCheck, Timer, UserRoundCheck } from "lucide-react";
import { Navbar } from "@/components/landing/Navbar";
import { Footer } from "@/components/landing/Footer";
import { Mark, Reveal } from "@/components/landing/HarmonyComponents";
import { Badge } from "@/components/ui/badge";
import { listPublishedListings, type PublicListing } from "@/lib/listings";

// The listing page (pivot doc §11, stage 1: *"Listing page live showing
// 'coming soon' — honest copy, no implied date"*).
//
// IT HAS TWO STATES NOW (17 Sep 2026), and the empty one is still the whole
// page below. What changed is that agents can be PUBLISHED - a builder writes
// the copy, records a real conversation, and presses a button
// (`agent_listing`) - so when there is something to browse, this browses it.
// When there is not, it says so in exactly the words it always did. Nothing
// here fakes a populated directory: the grid renders rows that exist or does
// not render.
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
// decisions"): no content hidden behind motion - every word here is on screen
// with JS off - one glyph, a short title and one sentence per tile, at most
// two Marks in a section, and mono only on labels, never on a sentence.

// Rendered per request, not at build time. The grid below is a D1 read, and a
// prerendered directory is one that shows whatever was published the day we
// last deployed - which, for a page whose whole job is to be current, is worse
// than being slightly slower.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Directory — Stranded",
  description:
    "A directory of agents that run on a schedule, work for days, and pause for approval. Not open yet — here is what it will be, and how an agent gets into it.",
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

  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <Navbar />

      <main className="flex-grow bg-[var(--page-bg)] px-6 pb-24 pt-32 md:px-12 md:pt-48">
        <div className="mx-auto max-w-3xl">
          <Reveal>
            <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
              {/* The eyebrow tells the truth about which of this page's two
                  states you are looking at, so a visitor never reads "not open
                  yet" directly above a grid of things to open. */}
              Directory {listings.length === 0 ? "· not open yet" : "· early"}
            </p>
            <h1 className="mb-6 text-4xl font-thin uppercase tracking-tight md:text-6xl">
              Agents that <span className="italic font-normal">work</span>
              <br />
              while you don&rsquo;t
            </h1>
            {/* §5's positioning line, verbatim. It is the one sentence in the
                strategy doc that is closed, and this page is the first surface
                to actually say it. */}
            <p className="mb-6 max-w-xl text-base leading-relaxed text-muted-foreground">
              A directory of agents that <Mark>run on a schedule</Mark>, work for days, and{" "}
              <Mark>pause for your approval</Mark>.
            </p>
          </Reveal>

          <Reveal delay={150}>
            {listings.length === 0 ? (
              /* The honest first sentence. A visitor who came here to browse
                 finds out in one line, above the fold, rather than after
                 scrolling a page that reads like a storefront. */
              <div className="mb-16 border-l-2 border-ink/15 pl-5">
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
            ) : (
              <div className="mb-16">
                <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                    Published so far
                  </p>
                  {/* Said plainly rather than dressed up. However few there
                      are, the count is the count - a storefront that hides how
                      small it is has told its first lie on the first screen. */}
                  <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                    {listings.length} {listings.length === 1 ? "agent" : "agents"}
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {listings.map((listing) => (
                    <ListingCard key={`${listing.teamSlug}/${listing.agentName}`} listing={listing} />
                  ))}
                </div>
              </div>
            )}
          </Reveal>

          <Reveal delay={200}>
            <h2 className="mb-2 text-2xl font-thin uppercase tracking-tight md:text-3xl">
              What will be in it
            </h2>
            <p className="mb-8 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
              Not chatbots. The agents built here do four things that a conversation window
              cannot.
            </p>
            <div className="mb-16 grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-2">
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
          </Reveal>

          <Reveal delay={250}>
            <h2 className="mb-2 text-2xl font-thin uppercase tracking-tight md:text-3xl">
              How an agent gets in
            </h2>
            <p className="mb-8 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
              By being built here. There is no application and no review queue.
            </p>

            <div className="mb-16 space-y-6">
              {/* The disclosure §11 stage 2 asks for, made before it applies
                  rather than after. "Told first" is a commitment this page can
                  keep; an opt-out would be inventing product on the owner's
                  behalf, so it is not claimed. */}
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
                  processor &mdash; your account, your prices, your money. That is ten minutes
                  of setup, not zero.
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
                  you. You can export your agent and its knowledge base whenever you like. You
                  cannot export the people.
                </p>
              </div>
            </div>
          </Reveal>

          {/* §6, said out loud. The single most tempting thing to leave off a
              page like this, which is exactly why it gets its own panel. */}
          <Reveal delay={300}>
            <div className="mb-16 rounded-md border border-border bg-sunken p-6 md:p-8">
              <p className="mb-2 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                The part most pages leave out
              </p>
              <p className="mb-3 text-base leading-relaxed text-foreground/90">
                We are not promising you customers.
              </p>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                The split is even: you build the agent and bring some of the audience, we build
                the infrastructure it runs on and do our share of the marketing once the
                directory is live. A builder arriving with no audience at all is not getting a
                growth channel here &mdash; they are getting somewhere very good to run an
                agent. Both are worth having. Only one of them is a promise we can keep today.
              </p>
            </div>
          </Reveal>

          <Reveal delay={350}>
            <div className="border-t border-ink/10 pt-10">
              <h2 className="mb-3 text-2xl font-thin uppercase tracking-tight md:text-3xl">
                Build one now
              </h2>
              <p className="mb-8 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
                The harness is finished and running &mdash; schedules, long runs, approvals,
                your own model key, your own MCP servers. Hosting is free while we are working
                out whether this is worth paying for. When that changes you will hear it from
                us, with notice, and not on a renewal screen.
              </p>
              <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-8">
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
          </Reveal>
        </div>
      </main>

      <Footer />
    </div>
  );
}

// One agent in the grid. Deliberately the SAME four facts the Listing tab
// previews for a builder - name, category, description, what it costs - so the
// thing they were writing copy against is the thing that ships.
function ListingCard({ listing }: { listing: PublicListing }) {
  return (
    <Link
      href={`/${listing.teamSlug}/${listing.agentName}`}
      className="group flex flex-col rounded-md border border-border bg-card p-5 transition-colors hover:border-border-strong"
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <h3 className="min-w-0 truncate font-sans text-base font-bold">{listing.displayName}</h3>
        {listing.category && <Badge tone="neutral">{listing.category}</Badge>}
      </div>
      <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">
        by {listing.operatorName}
      </p>
      <p className="mb-4 flex-1 text-[13px] leading-relaxed text-muted-foreground">
        {listing.summary ?? listing.purpose ?? "No description."}
      </p>
      <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
        <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
          {listing.pricingNote ?? "Pricing not stated"}
        </span>
        <ArrowRight
          className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
          aria-hidden
        />
      </div>
    </Link>
  );
}
