import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { ArrowRight, KeyRound, Lock, MessageSquare } from "lucide-react";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { getPublishedListing, type PublicListing } from "@/lib/listings";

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

async function loadListing(team: string, agent: string): Promise<PublicListing | null> {
  const { env } = await getCloudflareContext({ async: true });
  return getPublishedListing(env.DB, { teamSlug: team, agentName: agent });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ team: string; agent: string }>;
}): Promise<Metadata> {
  const { team, agent } = await params;
  const listing = await loadListing(decodeURIComponent(team), decodeURIComponent(agent)).catch(
    () => null,
  );
  if (!listing) return { title: "Agent — Stranded" };
  return {
    title: `${listing.displayName} — ${listing.operatorName} on Stranded`,
    description: listing.summary ?? listing.purpose ?? undefined,
  };
}

export default async function AgentListingPage({
  params,
}: {
  params: Promise<{ team: string; agent: string }>;
}) {
  const raw = await params;
  const team = decodeURIComponent(raw.team);
  const agent = decodeURIComponent(raw.agent);
  const listing = await loadListing(team, agent);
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
          {!listing ? (
            <NotListed team={team} agent={agent} chatHref={chatHref} />
          ) : (
            <Listing listing={listing} chatHref={chatHref} />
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

function Listing({ listing, chatHref }: { listing: PublicListing; chatHref: string }) {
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
            {listing.pricingNote ?? "Pricing not stated"}
          </span>
        </div>
      </div>

      {listing.demo.length > 0 && <Demo listing={listing} />}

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
