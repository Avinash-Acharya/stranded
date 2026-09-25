"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, EmptyState, PageBody, PageHeader } from "@/components/app/app-shell";
import { FleetGraph } from "@/components/app/fleet-graph";
import { GettingStarted } from "@/components/app/getting-started";
import { StuckAgents } from "@/components/app/stuck-agents";
import { SkeletonFleetGraph, SkeletonStatRail } from "@/components/ui/skeleton";
import { Button, LinkButton } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AGENT_STAGE_POLL_MS, TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";
import { LLM_CONFIGS_QUERY_KEY, fetchLlmConfigsList } from "@/lib/llm-configs";
import { Bot, CalendarClock, Users, Zap, type LucideIcon } from "lucide-react";

// Split out of /agents (Aug 2026): the graph used to live behind a toggle on
// the agents list page - this is that same fleet graph promoted to its own
// sidebar destination, so it reads as "what's my fleet doing" rather than
// competing with /agents' actual job (manage the list: create, edit,
// cleanup). Data fetching shares lib/team-agents.ts's query key with
// agents/page.tsx, agents/[name]/page.tsx and chat - so this page's own
// visit primes theirs (and vice versa) - rather than a shared hook: the
// pages' state needs have already diverged (this one has no create-agent
// form, no retry-cleanup, no list view) and forcing them through one hook
// would just reintroduce the coupling this split was for.

export default function OverviewPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const {
    data: agents,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    enabled: !!org,
    refetchInterval: AGENT_STAGE_POLL_MS,
  });
  const error = queryError instanceof Error ? queryError.message : null;
  // "No agents yet" used to always point at /onboarding ("Add your keys"),
  // even for a team that already has a key and just hasn't created an agent
  // yet - a dead-looking CTA for anyone past their first key. Cheap: this
  // query key is already primed by /connections and the new-agent card.
  const { data: llmConfigs } = useQuery({
    queryKey: LLM_CONFIGS_QUERY_KEY,
    queryFn: fetchLlmConfigsList,
    enabled: !!org,
  });
  const hasKeys = (llmConfigs?.length ?? 0) > 0;

  if (sessionPending || orgPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }
  if (!org) {
    router.push("/org");
    return null;
  }

  // Task 6 step 3's ordering, unchanged: primary pinned first.
  const sorted = agents
    ? [...agents].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    : null;

  const activeCount = sorted?.filter((a) => a.status === "active").length ?? 0;
  const taskCount = sorted?.reduce((sum, a) => sum + a.taskCount, 0) ?? 0;
  const runningCount = sorted?.filter((a) => a.currentStage).length ?? 0;
  // The two numbers this page had no way to show before the agents list
  // started carrying usage: what actually ran, and how many people were on the
  // other side of it. Summed across agents rather than fetched again - the
  // same request that drew the graph already has them.
  const runCount = sorted?.reduce((sum, a) => sum + a.runCount, 0) ?? 0;
  const userCount = sorted?.reduce((sum, a) => sum + a.endUserCount, 0) ?? 0;

  return (
    <AppShell>
      <PageHeader
        eyebrow="Last 7 days"
        title="Overview"
        description="What your agents have been doing, who has been using them, and how it all connects."
        action={
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Refresh
          </Button>
        }
      />

      {/* Full width, not the usual max-w-6xl: this page exists to show one
          wide diagram, and the cap was narrower than the diagram. */}
      <PageBody width="full">
        {error && (
          <p role="alert" className="mb-4 rounded-lg border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
            {error}
          </p>
        )}
        {/* An agent whose teardown stalled still holds a plan slot and is
            hidden from the sidebar's picker by construction, so this is the
            only place it can be seen or fixed. Renders nothing when there is
            nothing wrong - see StuckAgents. */}
        <StuckAgents />
        {/* Above the graph and outside the loading gate: this is the first
            screen after login and the checklist is the whole point of it
            until there is a fleet to look at. */}
        {/* Waits for the keys too: drawn before they load, "Add a model key"
            showed as not done for a team that has one. */}
        {sorted && llmConfigs && (
          <GettingStarted
            state={{ hasKeys, hasAgents: sorted.length > 0, hasTasks: taskCount > 0 }}
            agentName={sorted[0]?.name ?? null}
          />
        )}
        {!sorted && !error && (
          <>
            <SkeletonStatRail />
            <SkeletonFleetGraph />
          </>
        )}
        {sorted?.length === 0 && (
          <EmptyState
            title="Nothing here yet"
            message="Once you have an agent, this page shows what it ran, who used it, what woke it, and how it all connects. The checklist above is the shortest way there."
            action={
              hasKeys ? (
                <LinkButton href="/agents/new">+ New agent</LinkButton>
              ) : (
                <LinkButton href="/connections">Add a model key</LinkButton>
              )
            }
          />
        )}

        {/* A stat rail gives this page a focal point of its own instead of
            a header sitting directly on top of the graph - three numbers
            that only ever need data this page already fetched, no extra
            round trip. */}
        {sorted && sorted.length > 0 && (
          <>
            {/* Still one bordered strip cut into thirds. What each cell
                gains is a glyph, so the three numbers are told apart by
                shape rather than only by reading their labels. */}
            {/* Four tiles, not three, and the two new ones are the point: a
                run count and a user count. The rail used to be agents,
                scheduled tasks and running-now - three readings of the machine
                and none of the product. An agent nobody has used is the most
                important thing this page can tell a builder, and it could not
                say it. */}
            <div className="mb-8 grid grid-cols-2 divide-border border-2 border-foreground sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:border">
              <StatTile label="Agents" value={activeCount} icon={Bot} />
              <StatTile label="Runs" value={runCount} icon={CalendarClock} />
              <StatTile label="People" value={userCount} icon={Users} />
              <StatTile label="Running now" value={runningCount} icon={Zap} live={runningCount > 0} />
            </div>

            {/* The graph's "add agent" node sends you to the create form
                rather than duplicating it inline. It used to point at the
                agent list, which is gone - and that list would only have
                bounced you to an existing agent, never to a new one. */}
            <FleetGraph
              agents={sorted}
              teamSlug={org.slug}
              onAddAgent={() => router.push("/agents/new")}
            />
          </>
        )}
      </PageBody>
    </AppShell>
  );
}

function StatTile({
  label,
  value,
  icon: Icon,
  // The only tile that is ever allowed to be coloured, and only when the
  // number is not zero: "something is running right now" is a live state,
  // which is what the status colours are for.
  live = false,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  live?: boolean;
}) {
  return (
    <div className="flex items-center gap-4 bg-card px-6 py-5">
      <Icon
        className={cn("h-5 w-5 shrink-0", live ? "text-ok" : "text-muted-foreground")}
        aria-hidden
      />
      <div className="min-w-0">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
          {label}
        </p>
        <p className={cn("font-sans text-3xl font-bold tabular-nums leading-none", live && "text-ok")}>
          {value}
        </p>
      </div>
    </div>
  );
}
