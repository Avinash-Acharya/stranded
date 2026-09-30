"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bot, CalendarClock, Receipt, Store, Terminal, Users, Webhook } from "lucide-react";
import { EndUserShell } from "@/components/app/end-user-shell";
import { EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { BrandMark } from "@/components/ui/brand-mark";
import { agentSeed, teamSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  MY_AGENTS_QUERY_KEY,
  fetchMyAgents,
  relativeTime,
  type MyAgent,
  type MyTeam,
} from "@/lib/my-agents-client";
import { CUSTOMER_EVERYTHING_LINKS, customerAgentHref } from "@/lib/customer-nav";
import { cn } from "@/lib/utils";
import { DIRECTORY_LINKED } from "@/lib/features";

// THE PER-CUSTOMER DASHBOARD'S HOME (pivot doc §1/§3, 15 Sep 2026): every
// agent this person uses, grouped by the builder who runs it.
//
// GROUPED BY BUILDER, NOT FLATTENED, and the grouping is the product. This is
// the surface the pivot's "your customers sign up, pay, and get their own
// dashboard on day one" promises, and what a customer is actually managing is
// a set of relationships with different operators - each with their own
// terms, their own connected accounts and their own MCP endpoint. A flat list
// of agents would hide the one fact that explains why two of them behave
// differently, and would make the sentence this page has to carry - "this
// agent is run by its own operator, not by Stranded" - impossible to place.
//
// Deliberately a mirror of the builder's `/overview`, not a copy of it. Same
// stat rail, same card grammar, different nouns: a builder's rail counts
// agents, runs, people and what is running now; a customer has no "people" and
// no fleet, so theirs counts what they use, what they have run, and who they
// are buying from.
//
// AND IT IS WHERE EVERY CROSS-AGENT QUESTION LIVES NOW (18 Sep 2026). The
// sidebar used to carry "All connections", "All activity" and "Developer"
// alongside each agent's own Connections, Activity and Developer tabs -
// three pairs one word apart, where each account row was simply the agent
// row with a wider WHERE clause. They came out of the navigation and landed
// here, under the roster, which is the first thing that has ever made this
// page a destination rather than the turnstile it was: "everything I use,
// everything I have connected, everything that has run, and who runs it" is
// one question and this is now the one page that answers it.

export default function DashboardPage() {
  const {
    data: teams,
    isPending,
    error,
  } = useQuery({ queryKey: MY_AGENTS_QUERY_KEY, queryFn: fetchMyAgents });

  const agentCount = teams?.reduce((sum, t) => sum + t.agents.length, 0) ?? 0;
  const runCount = teams?.reduce(
    (sum, t) => sum + t.agents.reduce((n, a) => n + a.runCount, 0),
    0,
  );

  return (
    <EndUserShell>
      <PageHeader
        eyebrow="Your account"
        title="Your agents"
        description="Everything you use on Stranded, and who runs it. Each agent keeps its own memory, connected accounts and history for you."
        action={
          // "More agents" is a browsing problem, not a creating one - a
          // customer does not make agents, they find them. So the only way out
          // of this page is the directory, and it is here rather than only in
          // the empty state, where somebody who already has two would never
          // see it.
          DIRECTORY_LINKED ? (
            <LinkButton href="/directory" variant="outline" size="sm">
              <Store className="h-3.5 w-3.5" />
              Find more agents
            </LinkButton>
          ) : undefined
        }
      />

      <PageBody>
        {error && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
          >
            {error instanceof Error ? error.message : "Could not load your agents."}
          </p>
        )}

        {isPending && (
          <>
            <Skeleton className="mb-8 h-[92px] w-full" />
            <Skeleton className="h-40 w-full" />
          </>
        )}

        {teams && teams.length === 0 && (
          <EmptyState
            title="You are not using any agents yet"
            message="When you start a conversation with an agent hosted on Stranded, it appears here — along with your own connected accounts, your history and a way to reach it from your editor."
            icon={<Store className="h-8 w-8" />}
            action={DIRECTORY_LINKED ? <LinkButton href="/directory">Browse the directory</LinkButton> : undefined}
          />
        )}

        {teams && teams.length > 0 && (
          <>
            <div className="mb-8 grid grid-cols-3 divide-border border-2 border-foreground sm:divide-x dark:border">
              <StatTile label="Agents" value={agentCount} icon={Bot} />
              <StatTile label="Your runs" value={runCount ?? 0} icon={CalendarClock} />
              <StatTile label="Operators" value={teams.length} icon={Users} />
            </div>

            <div className="space-y-10">
              {teams.map((team) => (
                <TeamSection key={team.slug} team={team} />
              ))}
            </div>

            <EverythingRail />
          </>
        )}
      </PageBody>
    </EndUserShell>
  );
}

/**
 * The three pages that genuinely span operators, at the foot of the roster.
 *
 * WHY HERE AND NOT IN THE SIDEBAR. Each of these is a per-agent tab with the
 * scope widened, and a permanent row for each put two versions of the same
 * noun in one list - which is what "it feels redundant" was pointing at. The
 * questions are real but they are asked monthly ("what does Stranded hold on
 * my behalf in total?"), where "what did this agent just do" is asked
 * constantly. A page that is one click from the roster and named in a
 * sentence is the right weight for the first; a permanent row is the right
 * weight for the second.
 *
 * Under the agents rather than above them: somebody who opened this page came
 * for an agent, and a cross-cutting rail at the top would be furniture in
 * front of the thing.
 */
function EverythingRail() {
  return (
    <section className="mt-12 border-t-2 border-foreground pt-6 dark:border-t">
      <SectionHeader label="Across everything" />
      <div className="grid gap-3 sm:grid-cols-3">
        {CUSTOMER_EVERYTHING_LINKS.map((link) => {
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              className="group flex flex-col gap-2 rounded-md border border-border bg-card p-4 transition-colors hover:border-border-strong hover:bg-muted"
            >
              <span className="flex items-center gap-2">
                <Icon
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  strokeWidth={1.5}
                  aria-hidden
                />
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-foreground">
                  {link.label}
                </span>
              </span>
              <span className="text-[13px] leading-relaxed text-muted-foreground">
                {link.blurb}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function TeamSection({ team }: { team: MyTeam }) {
  return (
    <section>
      <SectionHeader
        label={
          <>
            <LiveBlobatar seed={teamSeed(team.slug)} size={32} />
            {team.name}
            {/* Who runs these, stated on the page and not only in the Terms.
                Our domain and our certificate are otherwise the only signal a
                customer has about whose software is answering them. */}
            <span className="font-sans text-[11px] font-normal normal-case tracking-normal text-muted-foreground">
              operator · stranded.page/{team.slug}
            </span>
          </>
        }
        count={team.agents.length}
      />

      {team.error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
        >
          Could not reach this operator&rsquo;s agents right now. {team.error}
        </p>
      )}

      {!team.error && team.agents.length === 0 && (
        <p className="rounded-lg border border-dashed border-border-strong bg-sunken px-4 py-6 text-center text-[13px] leading-relaxed text-muted-foreground">
          This operator has no agents available right now.
        </p>
      )}

      {/* Agents this person has actually used first. The overview lists a
          builder's whole public roster, which is deliberate - having used one
          agent from somebody is how you find out what else they offer, and
          that roster is public on their pages anyway. But a dashboard called
          "your agents" should open on the ones that are, with the rest below
          rather than interleaved by whatever order the registry happens to
          hold. */}
      <div className="grid gap-4 sm:grid-cols-2">
        {[...team.agents]
          .sort(
            (a, b) =>
              Number(b.runCount > 0) - Number(a.runCount > 0) ||
              (b.lastRunAt ?? "").localeCompare(a.lastRunAt ?? ""),
          )
          .map((agent) => (
            <AgentCard key={agent.name} team={team} agent={agent} />
          ))}
      </div>
    </section>
  );
}

function AgentCard({ team, agent }: { team: MyTeam; agent: MyAgent }) {
  return (
    <Card hover className="flex flex-col p-5">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <LiveBlobatar seed={agentSeed(team.slug, agent.name)} size={52} />
          <h3 className="min-w-0 truncate text-base font-semibold text-foreground">
            {agent.displayName}
          </h3>
        </div>
        {agent.suspended ? (
          // Said plainly, with no reason attached - a customer whose agent
          // stopped answering deserves to know that is why, and the operator's
          // reason is deliberately never carried to them.
          <Badge tone="err">Unavailable</Badge>
        ) : agent.category ? (
          <Badge tone="neutral">{agent.category}</Badge>
        ) : null}
      </div>

      <p className="mb-4 flex-1 text-[13px] leading-relaxed text-muted-foreground">
        {agent.purpose ?? agent.description ?? "No description yet."}
      </p>

      {/* WHAT THIS OPERATOR OFFERS ON THIS AGENT (17 Sep 2026), before you
          open it. Only what IS on offer, never what is not: a roster is a
          list, and "not offered" three times on every card is an inventory of
          somebody else's product decisions. The About tab inside an agent is
          where both halves get said, because that is a page explaining a
          relationship rather than a row in a list. */}
      {(agent.schedulesEnabled ||
        agent.installEnabled ||
        agent.webhooksEnabled ||
        agent.mcpEnabled ||
        agent.metered) && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {agent.schedulesEnabled && <Offer icon={CalendarClock}>Schedules</Offer>}
          {/* Slack's own mark, not a lucide glyph - the one offer on this row
              that names a product rather than a capability, and we already
              serve the artwork (brand-mark.tsx). */}
          {agent.installEnabled && (
            <Offer mark={<BrandMark brand="slack" className="h-3 w-3 shrink-0" />}>Slack</Offer>
          )}
          {agent.webhooksEnabled && <Offer icon={Webhook}>Webhook</Offer>}
          {agent.mcpEnabled && <Offer icon={Terminal}>Editor access</Offer>}
          {agent.metered && <Offer icon={Receipt}>Paid plan</Offer>}
        </div>
      )}

      <dl className="mb-4 grid grid-cols-2 gap-3 border-t border-border pt-3">
        <div>
          <dt className="text-[12px] text-muted-foreground">
            Your runs
          </dt>
          <dd className="font-mono text-sm font-bold tabular-nums">{agent.runCount}</dd>
        </div>
        <div>
          <dt className="text-[12px] text-muted-foreground">
            Last used
          </dt>
          <dd className="font-mono text-sm font-bold">{relativeTime(agent.lastRunAt)}</dd>
        </div>
      </dl>

      {/* Both land in the same place - this agent's own dashboard - and
          differ only in which tab. That is the point of the split
          (17 Sep 2026): the conversation is no longer somewhere else. It used
          to be on the public `/<team>/<agent>` URL, which is that agent's
          LISTING now; a customer who has already decided belongs inside their
          own dashboard for it, not back on the page that sold it to them. */}
      <div className="flex flex-wrap gap-2">
        <LinkButton
          href={customerAgentHref(team.slug, agent.name, "setup")}
          variant="outline"
          size="sm"
        >
          Manage
        </LinkButton>
        <LinkButton href={customerAgentHref(team.slug, agent.name)} size="sm">
          Open chat
        </LinkButton>
      </div>
    </Card>
  );
}

/** One thing this operator offers on this agent. Deliberately quieter than a
 *  `Badge`: these are facts about what is available, not states needing
 *  attention, and a row of coloured badges on every card would compete with
 *  the one badge that does mean something - "Unavailable". */
function Offer({
  icon: Icon,
  mark,
  children,
}: {
  icon?: typeof Bot;
  /** A brand's own artwork instead of a drawn glyph, for the offers that name
   *  a product rather than a capability. */
  mark?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-sunken px-2 py-0.5 text-[12px] text-muted-foreground">
      {mark}
      {Icon && <Icon className="h-3 w-3 shrink-0" strokeWidth={1.5} aria-hidden />}
      {children}
    </span>
  );
}

function StatTile({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: typeof Bot;
}) {
  return (
    <div className="flex items-center gap-4 bg-card px-5 py-5">
      <Icon className={cn("h-5 w-5 shrink-0 text-muted-foreground")} aria-hidden />
      <div className="min-w-0">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
          {label}
        </p>
        <p className="font-sans text-3xl font-bold tabular-nums leading-none">{value}</p>
      </div>
    </div>
  );
}
