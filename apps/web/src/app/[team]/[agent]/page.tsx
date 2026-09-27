import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { headers } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  Info,
  ArrowRight,
  CalendarDays,
  Eye,
  KeyRound,
  Lock,
  MessageSquare,
  Receipt,
  Server,
  Tag,
} from "lucide-react";
import { hasOperatorRunServer } from "@/lib/disclosure";
import { createAuth } from "@/lib/auth";
import { memberOrgIdBySlug } from "@/lib/team-lookup";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import { ThemeToggleIcon } from "@/components/app/theme-toggle";
import { AgentCard, listingTools, type AgentCardData } from "@/components/directory/agent-card";
import { ListingJsonLd } from "@/components/directory/listing-jsonld";
import { loadListing, loadPlans, loadReviews, requestOrigin } from "./load-listing";
import { readReviewSummaries } from "@/lib/reviews";
import { shareDescription, shareTitle } from "@/lib/share-copy";
import { AgentReviewForm } from "@/components/app/agent-review-form";
import { ShareButton } from "@/components/app/share-agent";
import { ReviewReply } from "@/components/app/review-reply";
import { Blobatar, agentSeed, personSeed, teamSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { Card } from "@/components/ui/card";
import { LinkButton, buttonVariants } from "@/components/ui/button";
import { getOwnListing, listPublishedListings, type PublicListing } from "@/lib/listings";
import {
  listPlansForListings,
  planAllowanceLabel,
  planFromLabel,
  planListingKey,
  planPriceLabel,
  type AgentPlan,
} from "@/lib/plans";

// THE AGENT'S OWN PAGE (17 Sep 2026) - `stranded.page/<team>/<agent>`, the
// shortest address in the product.
//
// IT USED TO BE THE CHAT. That was wrong in three ways at once and only
// obvious once there was something to compare it to. A stranger arriving at a
// bare message box has been given no reason to type in it: no idea what the
// agent does, who runs it, what it costs, or whether it works. It opened a
// WebSocket to somebody's Durable Object for every passer-by, which is both a
// cost and a way to wake an agent that nobody is actually using. And it left
// the product with no surface a builder could send anyone to - the thing every
// marketplace is actually made of is the page for ONE item.
//
// So this is that page: what it does, who runs it, what they charge, and a
// real conversation it really had. The chat moved inside the customer's own
// dashboard, where it belongs, one click away behind the button below.
//
// LAID OUT IN BANDS, not in one column of stacked cards (17 Sep 2026). The
// page is a sequence of full-width sections divided by hairlines - hero,
// what it does, the conversation, the price, the three things a customer
// should know, the way in - with the content inside each one held to a common
// left edge. The hero carries a metadata rail on the right (who runs it, what
// category, the cheapest tier, when it was listed), which is the one place in
// the product where a reader wants four unrelated facts at once and should
// not have to read four paragraphs to collect them.
//
// A SERVER COMPONENT, unlike almost everything else in this app, and for a
// reason this page has and the others do not: it is the page people SHARE.
// Rendering it on the server is what gives it a real <title> and description
// for a link preview, and what stops a shared URL resolving to a spinner. It
// reads D1 directly because `agent_listing` is a D1 table - there is no agent
// Worker call on this path at all, which is also what makes it safe to leave
// unauthenticated.

export const dynamic = "force-dynamic";

/** How many other agents to show at the foot of a listing. Enough to be a
 *  row, few enough that the page still ends with the agent it is about. */
const RELATED_LIMIT = 4;

// `loadListing` and `loadPlans` live in `./load-listing` so the social-card
// route can share their request cache - see that file.

/**
 * The other agents in the directory, for the row at the bottom.
 *
 * NEWEST, NOT "SIMILAR". There is no similarity signal worth the name yet -
 * category is free text a builder typed once - and a "related" row that is
 * secretly just a recent list is a small lie told by a heading. So the
 * heading says what the query does. One over the limit, because this page's
 * own listing is in the result and has to come out.
 *
 * Failure is empty rather than fatal: it is a courtesy row at the foot of
 * somebody else's page.
 */
const loadRelated = cache(
  async (team: string, agent: string): Promise<AgentCardData[]> => {
    const { env } = await getCloudflareContext({ async: true });
    const rows = await listPublishedListings(env.DB, RELATED_LIMIT + 1).catch(
      () => [] as PublicListing[],
    );
    const others = rows
      .filter((row) => !(row.teamSlug === team && row.agentName === agent))
      .slice(0, RELATED_LIMIT);
    if (others.length === 0) return [];
    const plans = await listPlansForListings(env.DB, others).catch(
      () => new Map<string, never[]>(),
    );
    const ratings = await readReviewSummaries(env.DB).catch(
      () => new Map<string, { average: number | null; count: number }>(),
    );
    return others.map((row) => ({
      teamSlug: row.teamSlug,
      agentName: row.agentName,
      displayName: row.displayName,
      operatorName: row.operatorName,
      summary: row.summary,
      purpose: row.purpose,
      category: row.category,
      tools: listingTools(row),
      rating: ratings.get(`${row.teamSlug}/${row.agentName}`) ?? null,
      pricingNote: row.pricingNote,
      priceLabel: planFromLabel(plans.get(planListingKey(row.teamSlug, row.agentName)) ?? []),
    }));
  },
);

/**
 * The DRAFT, for the one person allowed to see it: somebody on the team that
 * owns this agent, asking for `?preview=1`.
 *
 * WHY THE REAL PAGE RATHER THAN A MOCK ON THE BUILDER'S TAB. Before this, the
 * first time a builder saw their own listing was after a stranger could - the
 * "View it" link only appears once it is live. A preview that renders anything
 * other than this exact component is a preview of a different page, which is
 * the failure mode the old copy-preview card on the Listing tab already had.
 *
 * Null for everyone else, including signed-out visitors, so the parameter is
 * not a way to read unpublished copy off somebody else's team.
 */
const loadDraft = cache(async (team: string, agent: string): Promise<PublicListing | null> => {
  const { env } = await getCloudflareContext({ async: true });
  const session = await createAuth(env).api.getSession({ headers: await headers() });
  if (!session) return null;
  const organizationId = await memberOrgIdBySlug(env.DB, {
    userId: session.user.id,
    slug: team,
  });
  if (!organizationId) return null;
  return getOwnListing(env.DB, { organizationId, agentName: agent });
});

// THE ONE PAGE IN THIS PRODUCT THAT NEEDS ITS OWN SOCIAL CARD (17 Sep 2026).
//
// `layout.tsx` declares a single card for the whole site, and its reasoning was
// right at the time: every other route is behind a login, so a crawler
// following a shared link sees the sign-in page, and a per-page card would
// promise content the reader cannot open. This page broke that rule the day it
// shipped - it is public, it is the page builders hand out, and being shared is
// its entire job. Setting only `title`/`description` was not enough: Next
// merges metadata per segment, so the inherited `openGraph`/`twitter` blocks
// kept winning and every agent link previewed as the Stranded landing page.
//
// THE IMAGE IS STILL OURS, deliberately. `scripts/generate-og.mjs` exists
// because a crawler fetches a card cold with a short timeout, and rendering one
// per request would put satori plus a resvg WASM blob on the Worker. A
// per-listing image is worth having eventually - generated at publish time and
// stored, never per request - but the words carry the meaning, and they are the
// agent's now.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ team: string; agent: string }>;
}): Promise<Metadata> {
  const { team, agent } = await params;
  const listing = await loadListing(decodeURIComponent(team), decodeURIComponent(agent)).catch(
    () => null,
  );
  // Every absolute URL below hangs off the host this request arrived on, not
  // off the canonical one - see `requestOrigin`. Without it a preview link
  // unfurls into a card fetched from production.
  const metadataBase = new URL(await requestOrigin());

  // NOTHING PUBLISHED STILL NEEDS ITS OWN CARD, and this branch used to
  // return a bare title. A bare title is not neutral: Next MERGES a page's
  // metadata into the root layout's, so leaving `openGraph` out kept the
  // whole site-wide card - the product's headline, the product's blurb, and
  // `og:url` pointing at stranded.page - stapled to this agent's generated
  // image. That is what a builder sees when they paste an unpublished agent
  // into Slack and report that the preview "is not working": it works, and
  // it is advertising the wrong thing. So the card is declared here in full,
  // and `noindex` because there is nothing public at this address yet.
  if (!listing) {
    const title = "Agent — Stranded";
    const description =
      "This agent has not been listed yet. Its operator publishes it from their own dashboard.";
    return {
      metadataBase,
      title,
      description,
      robots: { index: false, follow: false },
      openGraph: {
        type: "website",
        siteName: "Stranded",
        url: `/${encodeURIComponent(decodeURIComponent(team))}/${encodeURIComponent(decodeURIComponent(agent))}`,
        title,
        description,
      },
      twitter: { card: "summary_large_image", title, description },
    };
  }

  // Padded to X's card lengths with facts the listing already holds - see
  // lib/share-copy.ts.
  const plans = await loadPlans(listing.teamSlug, listing.agentName);
  const title = shareTitle(listing);
  const description = shareDescription(listing, planFromLabel(plans));
  const canonical = `/${listing.teamSlug}/${listing.agentName}`;

  return {
    metadataBase,
    title: `${title} | Stranded`,
    description,
    // Absolute via `metadataBase` - a relative canonical is silently ignored
    // by every crawler that matters.
    alternates: { canonical },
    openGraph: {
      type: "website",
      siteName: "Stranded",
      url: canonical,
      title,
      description,
    },
    // Declared WITHOUT `images`, deliberately. The root layout sets
    // `twitter.images` to the site-wide /og.png, and Next overwrites the
    // whole `twitter` object rather than merging its keys - so redeclaring it
    // here is what drops that image and lets the file-based
    // `opengraph-image` fill `twitter:image` with this agent's own card.
    twitter: { card: "summary_large_image", title, description },
  };
}

/** The common horizontal frame. Every band on this page holds its content to
 *  the same left edge and the same width, which is what makes a stack of
 *  unrelated sections read as one page rather than as five panels. */
function Band({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`border-t border-border px-5 py-10 md:py-14 ${className}`}>
      <div className="mx-auto w-full max-w-5xl">{children}</div>
    </section>
  );
}

/** A band's title. Small, mono, uppercase - a label on a section rather than
 *  a heading competing with the agent's name. */
function BandTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-5 font-mono text-[11px] font-bold uppercase tracking-[0.2em]">{children}</h2>
  );
}

export default async function AgentListingPage({
  params,
  searchParams,
}: {
  params: Promise<{ team: string; agent: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const raw = await params;
  const team = decodeURIComponent(raw.team);
  const agent = decodeURIComponent(raw.agent);
  const wantsPreview = (await searchParams).preview === "1";

  const published = await loadListing(team, agent);
  // The draft is consulted only when asked for AND when there is nothing
  // published to show instead - so a live listing always renders live, and a
  // builder previewing one sees what their readers see.
  const draft = wantsPreview && !published ? await loadDraft(team, agent) : null;
  const listing = published ?? draft;

  // PRICING IS READ LIVE, unlike everything above it.
  //
  // The listing itself is a snapshot on purpose - a builder's words should not
  // change under somebody mid-read. A price is not words. A stale one is a
  // number a customer may act on, and the drift warning that suits a
  // description does not suit a bill, so this one field joins at request time
  // and a change is public the moment it is saved.
  const plans = listing ? await loadPlans(team, agent) : [];
  // Only under a live listing. A draft is a page one person can see, and a
  // row of other people's agents on it is an advert inside a preview.
  const related = published ? await loadRelated(team, agent) : [];
  const chatHref = `/dashboard/a/${encodeURIComponent(team)}/${encodeURIComponent(agent)}/chat`;
  const pagePath = `/${encodeURIComponent(team)}/${encodeURIComponent(agent)}`;
  const shareUrl = `${await requestOrigin()}${pagePath}`;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--page-bg)] text-foreground">
      {/* Only under a PUBLISHED listing. A draft preview is a page one person
          can see, and telling a crawler it is a product for sale would be
          submitting somebody's unfinished work to the index. */}
      {published && <ListingJsonLd listing={published} plans={plans} />}
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-5 py-4">
          <Link href="/" className="flex items-center gap-2 text-muted-foreground">
            {/* Small, and on the left where a publisher's mark goes - not the
                page's title. The name at the top of this page is the agent's;
                ours is the one under it saying who is holding the coats. It
                goes to the landing page, not the directory (owner, 25 Sep
                2026): a shared agent link is how a builder meets Stranded, and
                we are filling the supply side, not running a marketplace. */}
            <Image src="/logo.svg" alt="" width={18} height={18} className="dark:invert" />
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] hover:text-foreground">
              Stranded
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <Link href="/" className="text-[13px] text-muted-foreground hover:text-foreground">
              Make your own agent
            </Link>
            <ThemeToggleIcon />
          </div>
        </div>
      </header>

      {/* The breadcrumb. One line, and the only navigation on the page: a
          reader who arrived here from a shared link has no other way back
          into the directory, and a reader who came from it wants the way
          back exactly where they expect it. */}
      <nav className="border-b border-border px-5 py-2.5" aria-label="Breadcrumb">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-2 text-[12px] text-muted-foreground">
          <Link href="/directory" className="hover:text-foreground">
            Directory
          </Link>
          <span aria-hidden>/</span>
          <span className="truncate text-foreground">{listing?.displayName ?? agent}</span>
        </div>
      </nav>

      <main className="flex-1">
        {draft && (
          <div className="mx-auto w-full max-w-5xl px-5 pt-8">
            <PreviewBanner />
          </div>
        )}
        {!listing ? (
          <div className="mx-auto w-full max-w-5xl px-5 py-12">
            <NotListed team={team} agent={agent} chatHref={chatHref} />
          </div>
        ) : (
          <Listing
            listing={listing}
            plans={plans}
            related={related}
            chatHref={chatHref}
            // A draft preview has no share button: it is a page one person
            // can see.
            share={published ? { url: shareUrl, imagePath: `${pagePath}/opengraph-image/card` } : null}
          />
        )}
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto w-full max-w-5xl px-5 py-6">
          <p className="text-center text-[13px] leading-relaxed text-muted-foreground">
            Hosted on{" "}
            <Link href="/" className="underline underline-offset-2 hover:text-foreground">
              Stranded
            </Link>
            . This agent is run by its own operator, not by Stranded — being here is not an
            endorsement.
          </p>
        </div>
      </footer>
    </div>
  );
}

function Listing({
  listing,
  plans,
  related,
  chatHref,
  share,
}: {
  listing: PublicListing;
  plans: AgentPlan[];
  related: AgentCardData[];
  chatHref: string;
  share: { url: string; imagePath: string } | null;
}) {
  // "From $5/mo" beside the button, because the one thing somebody wants next
  // to a call to action is the smallest number they could pay. The free tier
  // wins that comparison when there is one, which is the honest answer.
  const priceLabel = planFromLabel(plans);
  // An agent that charges from the first message: the next step is picking a
  // tier, and the tiers are on this page - so the button goes there rather
  // than into a dashboard that would only show them again.
  const paidOnly = plans.length > 0 && plans.every((plan) => plan.priceAmount > 0);
  const startHref = paidOnly ? "#pricing" : chatHref;
  const startLabel = paidOnly ? "See plans" : "Start using it";
  const listedOn = listing.publishedAt
    ? new Date(listing.publishedAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  return (
    <>
      {/* HERO ------------------------------------------------------------ */}
      <section className="px-5 py-12 md:py-16">
        <div className="mx-auto grid w-full max-w-5xl gap-10 lg:grid-cols-[minmax(0,1fr)_220px]">
          <div>
            {/* The agent's face at the size a profile header earns, beside
                the one place its name is set large. Same seed as every other
                surface, so the creature a customer met on the directory is
                the one that answers them in the chat. */}
            <div className="mb-4 flex items-center gap-4">
              <LiveBlobatar seed={agentSeed(listing.teamSlug, listing.agentName)} size={120} />
              <h1 className="min-w-0 font-sans text-[32px] font-bold leading-tight tracking-tight sm:text-[40px]">
                {listing.displayName}
              </h1>
            </div>
            {listing.summary && (
              <p className="max-w-xl text-base leading-relaxed text-foreground/80">
                {listing.summary}
              </p>
            )}
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <LinkButton href={startHref}>
                {startLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </LinkButton>
              {share && (
                <ShareButton
                  url={share.url}
                  text={`${listing.displayName} by ${listing.operatorName}${listing.summary ? ` - ${listing.summary}` : ""}`}
                  imageSrc={share.imagePath}
                />
              )}
              <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                {priceLabel ?? listing.pricingNote ?? "Pricing not stated"}
              </span>
            </div>
          </div>

          {/* The rail. Four facts a reader collects at a glance instead of
              mining them out of prose - and the only place on the page where
              "who runs this" is stated as a field rather than as a sentence,
              because that is the question a stranger asks first. */}
          <dl className="flex flex-col gap-4 border-t border-border pt-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-1">
            <RailFact
              icon={<Blobatar seed={teamSeed(listing.teamSlug)} size={22} />}
              label="Run by"
              value={listing.operatorName}
            />
            {listing.category && (
              <RailFact
                icon={<Tag className="h-3.5 w-3.5" strokeWidth={1.5} />}
                label="Category"
                value={listing.category}
              />
            )}
            <RailFact
              icon={<Receipt className="h-3.5 w-3.5" strokeWidth={1.5} />}
              label="Price"
              value={priceLabel ?? listing.pricingNote ?? "Not stated"}
            />
            {listedOn && (
              <RailFact
                icon={<CalendarDays className="h-3.5 w-3.5" strokeWidth={1.5} />}
                label="Listed"
                value={listedOn}
              />
            )}
          </dl>
        </div>
      </section>

      {/* No "What it does" band (removed 26 Sep 2026). It showed `purpose`,
          the first line of the instructions cut at 100 characters, which the
          setup chat writes to the model ("You are a friendly..."). The
          summary above and the full instructions below already say it. */}

      {listing.disclosure && (
        <Band>
          <Reaches listing={listing} />
        </Band>
      )}

      {listing.instructions?.trim() && (
        <Band className="bg-sunken">
          <Instructions listing={listing} />
        </Band>
      )}

      {listing.demo.length > 0 && (
        <Band>
          <Demo listing={listing} />
        </Band>
      )}

      {plans.length > 0 && (
        <Band>
          <div id="pricing" className="scroll-mt-20">
            <Pricing listing={listing} plans={plans} chatHref={chatHref} />
          </div>
        </Band>
      )}

      {/* WHAT ITS OWN CUSTOMERS SAY. Always drawn, even at zero - "nobody has
          reviewed this yet" is an honest answer a stranger can weigh, and a
          section that appears only once an agent is popular is one that tells
          you least exactly when you need it most. */}
      <Band>
        <Reviews team={listing.teamSlug} agent={listing.agentName} />
      </Band>

      <Band>
        <BandTitle>What you should know</BandTitle>
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-3">
          {/* TWO VERSIONS, BECAUSE THE TRUE ONE DEPENDS ON THE AGENT. This
              said flatly that the operator never sees a connected account -
              true of a credential Stranded stores, and false where the agent
              reaches a service through a server the operator runs. Which of
              those applies is exactly what the disclosure band above knows,
              so the claim is now made from that rather than from a hope. */}
          <Fact
            icon={<Lock className="h-4 w-4" strokeWidth={1.5} />}
            title="Your accounts stay yours"
            body={
              hasOperatorRunServer(listing.disclosure)
                ? `Accounts Stranded stores for you are yours alone - ${listing.operatorName} never sees those. But this agent also reaches a server they run, and an account connected through it is reached by their software. Revoke at the service itself to be certain.`
                : `If this agent needs to sign in somewhere as you, you connect that account yourself and ${listing.operatorName} never sees it. Disconnect it and Stranded throws the access away.`
            }
          />
          <Fact
            icon={<KeyRound className="h-4 w-4" strokeWidth={1.5} />}
            title="Their key, their bill"
            body="Runs happen on the operator's own model account. Whatever they charge you for that — if anything — is between you and them; Stranded is not in the money flow."
          />
          <Fact
            icon={<MessageSquare className="h-4 w-4" strokeWidth={1.5} />}
            title="Your conversation is yours"
            body="The operator sees that you ran it and how much it cost. What you said to it is not written to anything they can read."
          />
        </div>
      </Band>

      {/* GETTING STARTED -------------------------------------------------- */}
      <Band className="bg-sunken">
        <BandTitle>Getting started</BandTitle>
        <p className="mb-6 max-w-2xl text-[15px] leading-relaxed text-foreground/80">
          Sign in and you get your own copy of {listing.displayName} — its own
          memory of your work, your own connected accounts, and your own history. Nothing is
          shared with anyone else who uses it.
        </p>
        <LinkButton href={startHref}>
          {startLabel}
          <ArrowRight className="h-3.5 w-3.5" />
        </LinkButton>
      </Band>

      {related.length > 0 && (
        <Band>
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.2em]">
              Recently listed
            </h2>
            <Link
              href="/directory"
              className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground hover:text-foreground"
            >
              All agents
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((row) => (
              <AgentCard key={`${row.teamSlug}/${row.agentName}`} listing={row} />
            ))}
          </div>
        </Band>
      )}
    </>
  );
}

function RailFact({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
        <span aria-hidden>{icon}</span>
        {label}
      </dt>
      <dd className="mt-1 text-[13px] leading-snug text-foreground">{value}</dd>
    </div>
  );
}

// THE DEMO IS THE PAGE'S ONE PIECE OF EVIDENCE, so it says where it came from.
// Every turn below was really produced by this agent, on the customer path,
// and the publish route is what guarantees that - the builder picks which
// messages, never what they say (lib/listing-demo.ts).
/**
 * WHAT THIS AGENT CAN ACTUALLY REACH, and who is on the other end.
 *
 * MACHINE-GENERATED, and that is the point. Everything else on this page is
 * the operator's words - the summary, the purpose, the instructions below.
 * This band is derived from the rows the agent runs on, snapshotted when they
 * pressed Publish, and it is the only thing here they cannot write around.
 *
 * THE WARNING IS THE WHOLE FEATURE. A connection to a vendor Stranded listed
 * and a connection to a server the operator runs themselves look identical in
 * every other surface of this product, and they are not the same risk: in the
 * second case the sign-in happens with the operator's server, so they may hold
 * a live grant to your account that disconnecting at Stranded does not touch.
 * A visitor reading one line on this page should be able to tell which kind
 * they are about to sign in to.
 */
function Reaches({ listing }: { listing: PublicListing }) {
  const disclosure = listing.disclosure;
  if (!disclosure) return null;
  const flagged = hasOperatorRunServer(disclosure);
  const captured = listing.publishedAt
    ? new Date(listing.publishedAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;

  return (
    <>
      <BandTitle>What it can reach</BandTitle>

      {disclosure.connections.length > 0 ? (
        <ul className="mb-6 max-w-2xl space-y-px overflow-hidden rounded-md border border-border bg-border">
          {disclosure.connections.map((connection) => (
            <li key={connection.id} className="bg-paper px-4 py-3">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-[15px] font-medium">{connection.label}</span>
                {connection.host && (
                  <span className="font-mono text-[12px] text-muted-foreground">
                    {connection.host}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[13px] text-foreground/70">
                {connection.origin === "platform" ? "Listed by Stranded. " : `Added by ${listing.operatorName}. `}
                {/* Said from the server's own sign-in type: a server needing
                    none was told "you sign in" (26 Sep 2026). An older
                    snapshot has no type and keeps the old line. */}
                {connection.auth === "none"
                  ? "Needs no sign-in."
                  : connection.auth === "token"
                    ? `Reached with ${listing.operatorName}'s own key - you do not sign in.`
                    : connection.origin === "platform"
                      ? "You sign in to this service yourself."
                      : "You sign in through the address shown."}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-6 max-w-2xl text-[15px] leading-relaxed text-foreground/80">
          Nothing outside Stranded. This agent reaches no other service.
        </p>
      )}

      {flagged && (
        <div className="mb-6 flex max-w-2xl gap-3 rounded-md border border-border bg-sunken px-4 py-3">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
          <p className="text-[13px] leading-relaxed text-foreground/80">
            {/* A heads-up, not a stop sign (owner, 26 Sep 2026): the red box
                and "does not vet" read as "do not enter" and customers left.
                The two facts stay - who added the address, and where access
                is revoked - because they are what this band is for. "Added",
                not "runs" (25 Sep 2026): we know who added the address, not
                who runs it. */}
            Heads up: {listing.operatorName} added{" "}
            {disclosure.connections.filter((c) => c.origin === "operator" && c.auth !== "none" && c.auth !== "token").length === 1
              ? "this server"
              : "these servers"}
            , so check you recognise the address. To remove access completely later, revoke
            it in the service&rsquo;s own settings too.
          </p>
        </div>
      )}

      <dl className="grid max-w-2xl grid-cols-1 gap-x-8 gap-y-3 text-[13px] sm:grid-cols-2">
        <div>
          <dt className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">
            Can be started by
          </dt>
          <dd className="mt-1">{disclosure.triggers.join(", ")}</dd>
        </div>
        {disclosure.schedules.length > 0 && (
          <div>
            <dt className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">
              Runs on its own
            </dt>
            <dd className="mt-1 space-y-0.5">
              {disclosure.schedules.map((schedule) => (
                <div key={schedule.name}>
                  {schedule.name}{" "}
                  <span className="font-mono text-[12px] text-muted-foreground">
                    {schedule.schedule}
                  </span>
                </div>
              ))}
            </dd>
          </div>
        )}
        {disclosure.tools.length > 0 && (
          <div>
            <dt className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">
              Built-in tools
            </dt>
            <dd className="mt-1 font-mono text-[12px]">{disclosure.tools.join(", ")}</dd>
          </div>
        )}
        {disclosure.browserAccess !== "off" && (
          <div>
            <dt className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">
              Open web
            </dt>
            <dd className="mt-1">
              {/* THE ALLOWLIST, WHERE THERE IS ONE, AND THE TRUTH WHERE THERE
                  IS NOT. A driven agent cannot be allowlisted at all - the
                  model writes the navigation - so it says "any website"
                  rather than showing a list nothing enforces. */}
              {disclosure.browserAccess === "drive" ? (
                "Can open any website and click through it"
              ) : disclosure.egressHosts.length > 0 ? (
                <>
                  Can read pages on{" "}
                  <span className="font-mono text-[12px]">
                    {disclosure.egressHosts.join(", ")}
                  </span>{" "}
                  and nowhere else
                </>
              ) : (
                "Can read pages on any website"
              )}
            </dd>
          </div>
        )}
        {disclosure.sandbox && (
          <div>
            <dt className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">
              Code execution
            </dt>
            <dd className="mt-1">Runs code in a sandbox with no network access</dd>
          </div>
        )}
      </dl>

      {captured && (
        <p className="mt-6 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">
          <Server className="h-3.5 w-3.5" strokeWidth={1.5} />
          Read from the agent itself on {captured}
        </p>
      )}
    </>
  );
}

/**
 * THE OPERATOR'S INSTRUCTIONS, PUBLISHED (21 Sep 2026).
 *
 * Nobody else in this category does this - not Pickaxe, not MindStudio, not
 * Stammer. The objection is that it gives the product away, and for a real
 * vertical agent it does not: the value is in the knowledge base, the
 * connections and the model choice, and reading a legal-intake agent's prompt
 * does not hand you the firm's precedent library. Where the prompt IS most of
 * the product, publishing selects against that, which is the intended effect.
 *
 * A CLAIM, NOT A GUARANTEE, and the page says so in those words. The band
 * above is the check on it.
 */
function Instructions({ listing }: { listing: PublicListing }) {
  if (!listing.instructions?.trim()) return null;
  return (
    <>
      <BandTitle>What it was told to do</BandTitle>
      <p className="mb-5 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        The operator&rsquo;s own instructions to this agent, published in full. They say what it
        is meant to do; the section above says what it can actually reach.
      </p>
      <pre className="max-w-2xl overflow-x-auto whitespace-pre-wrap rounded-md border border-border bg-paper px-4 py-4 font-mono text-[12px] leading-relaxed text-foreground/85">
        {listing.instructions}
      </pre>
    </>
  );
}

function Demo({ listing }: { listing: PublicListing }) {
  const recorded = listing.demoRecordedAt
    ? new Date(listing.demoRecordedAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.2em]">
          A real conversation
        </h2>
        {recorded && (
          <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
            recorded {recorded}
          </p>
        )}
      </div>
      <Card className="max-w-3xl space-y-4 p-5">
        {listing.demo.map((turn) => (
          <div key={turn.id} className={turn.role === "user" ? "text-right" : "text-left"}>
            <div
              className={
                turn.role === "user"
                  ? "inline-block max-w-[85%] rounded-md bg-foreground px-3.5 py-2.5 text-left text-[13px] leading-relaxed text-background"
                  : "inline-block max-w-[85%] rounded-md border border-border bg-sunken px-3.5 py-2.5 text-[13px] leading-relaxed"
              }
            >
              <ChatMarkdown text={turn.text} />
            </div>
          </div>
        ))}
      </Card>
      <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        Not a script. {listing.operatorName} had this conversation with {listing.displayName} and
        chose which of it to show — Stranded records the words, they only pick the messages.
      </p>
    </>
  );
}

function Fact({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="bg-card p-5">
      <div className="mb-3 text-muted-foreground">{icon}</div>
      <p className="mb-1.5 font-mono text-[11px] font-bold uppercase tracking-widest">{title}</p>
      <p className="text-[13px] leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}

// NOT PUBLISHED IS NOT THE SAME AS NOT THERE. The agent may be perfectly real
// and perfectly in use - its builder simply has not written a listing for it,
// which is the state every agent that existed before this feature is in. So
// this says what is true and still offers the door, rather than a 404 that
// would break every link a builder has already handed out.
function NotListed({
  team,
  agent,
  chatHref,
}: {
  team: string;
  agent: string;
  chatHref: string;
}) {
  return (
    <Card className="max-w-2xl p-8">
      <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
        {team}
      </p>
      <h1 className="mb-4 font-sans text-[26px] font-bold leading-none tracking-tight">{agent}</h1>
      <p className="mb-6 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
        This agent has no public listing yet — its operator has not published one. If you were
        sent here on purpose, it still works: open it and it will have its own memory of your
        work, your own connected accounts and your own history.
      </p>
      <LinkButton href={chatHref}>
        Open it
        <ArrowRight className="h-3.5 w-3.5" />
      </LinkButton>
    </Card>
  );
}

/**
 * The tiers, as their builder declared them, each with the button that buys it.
 *
 * THE BUTTON IS NOT THE CHECKOUT LINK. A payment has to be attributable to
 * somebody, and the reference that makes that possible is the reader's
 * end-user id - which does not exist until they have signed in. So a paid
 * tier links to `/api/me/checkout`, which signs the reader in first and only
 * then hands them the builder's link with the reference on it (26 Sep 2026;
 * until then the Pay button lived only inside the dashboard). A tier with no
 * link pasted gets no button, and a free tier starts the chat.
 */
function Pricing({
  listing,
  plans,
  chatHref,
}: {
  listing: PublicListing;
  plans: AgentPlan[];
  chatHref: string;
}) {
  // The columns follow the tier count. This grid draws its dividers by
  // letting `bg-border` show through a 1px gap, which means a row that is not
  // full does not leave a gap - it leaves a grey rectangle where the missing
  // tier would be. Four tiers is the cap (`MAX_PLANS_PER_AGENT`), so there are
  // only four cases and naming them beats a runtime-built class string that
  // Tailwind cannot see to compile.
  const columns =
    plans.length >= 4
      ? "sm:grid-cols-2 lg:grid-cols-4"
      : plans.length === 3
        ? "sm:grid-cols-3"
        : plans.length === 2
          ? "sm:grid-cols-2"
          : "";
  return (
    <>
      <BandTitle>What it costs</BandTitle>
      <div
        className={`grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border ${columns}`}
      >
        {plans.map((plan) => (
          <div key={plan.id} className="bg-card p-5">
            <p className="mb-1 font-mono text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
              {plan.name}
            </p>
            <p className="mb-1 font-sans text-[22px] font-bold leading-none tracking-tight">
              {planPriceLabel(plan)}
            </p>
            <p className="text-[13px] leading-relaxed text-foreground/80">
              {planAllowanceLabel(plan)}
            </p>
            {plan.blurb && (
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                {plan.blurb}
              </p>
            )}
            {plan.priceAmount === 0 ? (
              <LinkButton href={chatHref} variant="outline" size="sm" className="mt-4">
                Start free
              </LinkButton>
            ) : plan.checkoutUrl ? (
              // A plain <a>: next/link would prefetch this route, and the
              // route enrols a signed-in reader with this operator.
              <a
                href={`/api/me/checkout?${new URLSearchParams({ team: listing.teamSlug, agent: listing.agentName, plan: plan.id })}`}
                className={`${buttonVariants({ variant: "outline", size: "sm" })} mt-4`}
              >
                Choose {plan.name}
              </a>
            ) : null}
          </div>
        ))}
      </div>
      {/* What the unit on those tiers actually means, before anybody buys
          one. Words-only answers stopped being free on 23 Sep 2026 (a
          one-run pack was unlimited chat); this said they were until 25 Sep. */}
      <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        A run is one message the agent answers, whether it replies in words or uses its
        tools. A message that fails is not counted.
      </p>
      <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        Billed by {listing.operatorName} through their own payment provider — Stranded never
        holds your card and takes no cut. You sign in first, so the payment is tied to your
        account, then pay on {listing.operatorName}&rsquo;s own checkout and land in your
        dashboard.
      </p>
      {listing.pricingNote && (
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
          {listing.pricingNote}
        </p>
      )}
    </>
  );
}

// Shown only to somebody on the owning team, and only when nothing is
// published - so it can never appear on a page a customer is reading.
function PreviewBanner() {
  return (
    <p className="flex items-start gap-2 rounded-md border border-warn-line bg-warn-soft px-4 py-3 text-[13px] leading-relaxed text-warn">
      <Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>
        Preview. This is your listing as a stranger would read it &mdash; nobody else can see
        this page until you publish it from the Listing tab.
      </span>
    </p>
  );
}

/**
 * THE REVIEWS BAND (22 Sep 2026).
 *
 * SERVER-RENDERED, and that is the point: most people reading a listing are
 * not signed in, and the opinions of an agent's own customers are the part of
 * this page a stranger came for. They arrive in the HTML. Only the write half
 * - `AgentReviewForm` - is a client island, and it draws nothing at all for
 * anybody who has not used the agent.
 *
 * A FACE PER REVIEWER, from `personSeed` on the published author name. Not
 * `agentSeed`'s rule, deliberately: a blobatar is normally seeded off an
 * ADDRESS rather than a display name, because a name is edited and a face
 * that changes on a rename is decoration that lies. Here the published name
 * IS the identity - it is what the author chose to be known as on this page,
 * there is no stable address to use instead (the end-user id is the opaque
 * value /privacy exists to keep off surfaces like this one), and a reviewer
 * who reworded their name choosing a new face is the correct behaviour rather
 * than a bug.
 *
 * NO STAR ROW PER REVIEW BEYOND THE NUMBER. Five glyphs repeated down a
 * column is a lot of ink for one integer, and the header already carries the
 * average.
 */
async function Reviews({ team, agent }: { team: string; agent: string }) {
  const { reviews, average, count } = await loadReviews(team, agent);
  return (
    <>
      <span id="reviews" aria-hidden />
      <BandTitle>What its customers say</BandTitle>
      {average === null ? (
        <p className="max-w-2xl text-[15px] leading-relaxed text-foreground/80">
          Nobody has reviewed this agent yet. Only people who have actually run it can, so this
          stays empty until it has been used.
        </p>
      ) : (
        <p className="flex items-baseline gap-3 text-[15px] text-foreground/80">
          <span className="font-mono text-[28px] font-bold tracking-tight text-foreground">
            {average.toFixed(1)}
          </span>
          <span>
            out of 5, from {count} {count === 1 ? "customer" : "customers"}
          </span>
        </p>
      )}

      {reviews.length > 0 && (
        <ul className="mt-6 space-y-5">
          {reviews.map((review) => (
            <li key={review.id} className="flex gap-3">
              <Blobatar seed={personSeed(review.authorName)} size={32} className="mt-0.5" />
              <div className="min-w-0">
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-[14px] font-medium text-foreground">
                    {review.authorName}
                  </span>
                  <span className="font-mono text-[12px] text-muted-foreground">
                    {review.rating}/5
                  </span>
                </p>
                {review.body && (
                  <p className="mt-1 max-w-2xl whitespace-pre-line text-[14px] leading-relaxed text-foreground/80">
                    {review.body}
                  </p>
                )}
                {review.replyBody && (
                  <div className="mt-2 max-w-2xl border-l-2 border-ink/15 pl-3">
                    <p className="text-[12px] font-medium text-muted-foreground">Reply from the operator</p>
                    <p className="mt-0.5 whitespace-pre-line text-[14px] leading-relaxed text-foreground/80">
                      {review.replyBody}
                    </p>
                  </div>
                )}
                <ReviewReply team={team} agent={agent} reviewId={review.id} existing={review.replyBody} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <AgentReviewForm team={team} agent={agent} />
    </>
  );
}
