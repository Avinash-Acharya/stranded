import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { headers } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { ArrowRight, Eye, KeyRound, Lock, MessageSquare } from "lucide-react";
import { createAuth } from "@/lib/auth";
import { memberOrgIdBySlug } from "@/lib/team-lookup";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { getOwnListing, getPublishedListing, type PublicListing } from "@/lib/listings";
import {
  listPlansBySlug,
  planAllowanceLabel,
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
// A SERVER COMPONENT, unlike almost everything else in this app, and for a
// reason this page has and the others do not: it is the page people SHARE.
// Rendering it on the server is what gives it a real <title> and description
// for a link preview, and what stops a shared URL resolving to a spinner. It
// reads D1 directly because `agent_listing` is a D1 table - there is no agent
// Worker call on this path at all, which is also what makes it safe to leave
// unauthenticated.

export const dynamic = "force-dynamic";

// ONE READ PER REQUEST, NOT TWO. `generateMetadata` and the page body both
// need the listing, and Next calls them separately - without `cache()` every
// visit was two identical D1 queries, because React only dedupes `fetch`, not
// an arbitrary async function. Request-scoped, so nothing is ever shared
// between two visitors.
const loadListing = cache(
  async (team: string, agent: string): Promise<PublicListing | null> => {
    const { env } = await getCloudflareContext({ async: true });
    return getPublishedListing(env.DB, { teamSlug: team, agentName: agent });
  },
);

const loadPlans = cache(async (team: string, agent: string): Promise<AgentPlan[]> => {
  const { env } = await getCloudflareContext({ async: true });
  return listPlansBySlug(env.DB, { teamSlug: team, agentName: agent }).catch(() => []);
});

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
  if (!listing) return { title: "Agent \u2014 Stranded" };

  const title = `${listing.displayName} \u2014 by ${listing.operatorName}`;
  const description =
    listing.summary ??
    listing.purpose ??
    `${listing.displayName}, an agent run by ${listing.operatorName} and hosted on Stranded.`;
  const canonical = `/${listing.teamSlug}/${listing.agentName}`;

  return {
    title: `${title}, on Stranded`,
    description,
    // Absolute via the root layout's `metadataBase` - a relative canonical is
    // silently ignored by every crawler that matters.
    alternates: { canonical },
    openGraph: {
      type: "website",
      siteName: "Stranded",
      url: canonical,
      title,
      description,
    },
    twitter: { card: "summary_large_image", title, description },
  };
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
  const chatHref = `/dashboard/a/${encodeURIComponent(team)}/${encodeURIComponent(agent)}/chat`;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--page-bg)] text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-5 py-4">
          <Link href="/directory" className="flex items-center gap-2 text-muted-foreground">
            {/* Small, and on the left where a publisher's mark goes - not the
                page's title. The name at the top of this page is the agent's;
                ours is the one under it saying who is holding the coats. */}
            <Image src="/logo.svg" alt="" width={18} height={18} className="dark:invert" />
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] hover:text-foreground">
              Stranded
            </span>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 px-5 py-10 md:py-16">
        <div className="mx-auto w-full max-w-3xl">
          {draft && <PreviewBanner />}
          {!listing ? (
            <NotListed team={team} agent={agent} chatHref={chatHref} />
          ) : (
            <Listing listing={listing} plans={plans} chatHref={chatHref} />
          )}
        </div>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto w-full max-w-3xl px-5 py-6">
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
  chatHref,
}: {
  listing: PublicListing;
  plans: AgentPlan[];
  chatHref: string;
}) {
  // "From $5/mo" beside the button, because the one thing somebody wants next
  // to a call to action is the smallest number they could pay. The free tier
  // wins that comparison when there is one, which is the honest answer.
  const cheapest = plans.length > 0 ? [...plans].sort((a, b) => a.priceAmount - b.priceAmount)[0]! : null;
  return (
    <>
      <div className="mb-10">
        <p className="mb-3 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
          {listing.category && <Badge tone="neutral">{listing.category}</Badge>}
          <span>by {listing.operatorName}</span>
        </p>
        <h1 className="mb-4 font-sans text-[32px] font-bold leading-none tracking-tight sm:text-[40px]">
          {listing.displayName}
        </h1>
        {listing.summary && (
          <p className="mb-3 max-w-2xl text-base leading-relaxed text-foreground/80">
            {listing.summary}
          </p>
        )}
        {listing.purpose && listing.purpose !== listing.summary && (
          <p className="max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
            {listing.purpose}
          </p>
        )}

        <div className="mt-7 flex flex-wrap items-center gap-4">
          <LinkButton href={chatHref}>
            Start using it
            <ArrowRight className="h-3.5 w-3.5" />
          </LinkButton>
          <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
            {cheapest
              ? plans.length > 1
                ? `From ${planPriceLabel(cheapest)}`
                : planPriceLabel(cheapest)
              : (listing.pricingNote ?? "Pricing not stated")}
          </span>
        </div>
      </div>

      {listing.demo.length > 0 && <Demo listing={listing} />}

      {plans.length > 0 && <Pricing listing={listing} plans={plans} chatHref={chatHref} />}

      <section className="mb-10">
        <h2 className="mb-4 font-mono text-[11px] font-bold uppercase tracking-[0.2em]">
          What you should know
        </h2>
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-3">
          <Fact
            icon={<Lock className="h-4 w-4" strokeWidth={1.5} />}
            title="Your accounts stay yours"
            body={`If this agent needs to sign in somewhere as you, you connect that account yourself and ${listing.operatorName} never sees it. Disconnect it and Stranded throws the access away.`}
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
      </section>

      <section className="rounded-md border border-border bg-sunken p-6 md:p-8">
        <p className="mb-2 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Getting started
        </p>
        <p className="mb-5 text-[13px] leading-relaxed text-muted-foreground">
          Sign in with Google and you get your own copy of {listing.displayName} — its own memory
          of your work, your own connected accounts, and your own history. Nothing is shared with
          anyone else who uses it.
        </p>
        <LinkButton href={chatHref}>
          Start using it
          <ArrowRight className="h-3.5 w-3.5" />
        </LinkButton>
      </section>
    </>
  );
}

// THE DEMO IS THE PAGE'S ONE PIECE OF EVIDENCE, so it says where it came from.
// Every turn below was really produced by this agent, on the customer path,
// and the publish route is what guarantees that - the builder picks which
// messages, never what they say (lib/listing-demo.ts).
function Demo({ listing }: { listing: PublicListing }) {
  const recorded = listing.demoRecordedAt
    ? new Date(listing.demoRecordedAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;
  return (
    <section className="mb-10">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.2em]">
          A real conversation
        </h2>
        {recorded && (
          <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
            recorded {recorded}
          </p>
        )}
      </div>
      <Card className="space-y-4 p-5">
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
      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
        Not a script. {listing.operatorName} had this conversation with {listing.displayName} and
        chose which of it to show — Stranded records the words, they only pick the messages.
      </p>
    </section>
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
    <Card className="p-8">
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
 * The tiers, as their builder declared them.
 *
 * NO CHECKOUT BUTTON HERE, deliberately. A payment has to be attributable to
 * somebody, and the reference that makes that possible is the reader's
 * end-user id - which does not exist until they have signed in and this
 * operator has a row for them. Putting a Pay link on a page a stranger can
 * load would mean either sending them to checkout with no reference (a payment
 * nobody can match) or inventing one (a payment matched to the wrong person).
 * So the public page prices the thing and the button says "start", and the
 * actual Subscribe link lives inside the customer's own dashboard, where we
 * know who they are.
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
  return (
    <section className="mb-10">
      <h2 className="mb-4 font-mono text-[11px] font-bold uppercase tracking-[0.2em]">
        What it costs
      </h2>
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-2">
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
          </div>
        ))}
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
        Billed by {listing.operatorName} through their own payment provider — Stranded never
        holds your card and takes no cut.{" "}
        <Link href={chatHref} className="underline underline-offset-2 hover:text-foreground">
          Start using it
        </Link>{" "}
        and you can pick a tier from your own dashboard.
      </p>
      {listing.pricingNote && (
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          {listing.pricingNote}
        </p>
      )}
    </section>
  );
}

// Shown only to somebody on the owning team, and only when nothing is
// published - so it can never appear on a page a customer is reading.
function PreviewBanner() {
  return (
    <p className="mb-8 flex items-start gap-2 rounded-md border border-warn-line bg-warn-soft px-4 py-3 text-[13px] leading-relaxed text-warn">
      <Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>
        Preview. This is your listing as a stranger would read it &mdash; nobody else can see
        this page until you publish it from the Listing tab.
      </span>
    </p>
  );
}
