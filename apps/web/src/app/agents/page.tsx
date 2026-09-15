"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, EmptyState, PageBody, PageHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";
import { SkeletonCardGrid } from "@/components/ui/skeleton";
import { fetchTeamPlan, isUnlimited } from "@/lib/plan-client";
import {
  AGENT_STAGE_POLL_MS,
  TEAM_AGENTS_QUERY_KEY,
  USAGE_WINDOW_DAYS,
  fetchTeamAgents,
} from "@/lib/team-agents";
import { LLM_CONFIGS_QUERY_KEY, fetchLlmConfigsList } from "@/lib/llm-configs";
import { cn } from "@/lib/utils";

export default function AgentsPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const queryClient = useQueryClient();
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
  // The team's agent ceiling. Enforced in apps/agent (planAgentCreation,
  // reading the maxAgents claim on the capability token) - this is only so
  // the page can say how much room is left and stop offering a create it
  // knows will be refused. Not polled with the agent list: a plan changes on
  // a billing event, not on a five-second timer.
  const { data: teamPlan } = useQuery({
    queryKey: ["team-plan"],
    queryFn: fetchTeamPlan,
    enabled: !!org,
    staleTime: 60_000,
  });
  // Task 6 step 6: tracks which "Retry cleanup" button is mid-flight, so a
  // double-click can't fire the retry-destroy RPC twice for the same row.
  const [retrying, setRetrying] = useState<string | null>(null);

  // Distinct from the query's own `error` above (that one reflects the last
  // GET /api/team/agents itself) - this is for the retry-destroy action's
  // own outcome, so a failed retry doesn't get silently overwritten the next
  // time the poll above refetches successfully.
  const [actionError, setActionError] = useState<string | null>(null);

  // Creating an agent used to skip the model question entirely - it always
  // landed on the team's default "llm" key with no chance to say otherwise,
  // and the only way to point it at a different key or add a new one was a
  // second trip through the edit page after the fact. This is the onboarding
  // flow's own "which key" question, asked here instead: pick one of the
  // team's stored keys, or add a new one, before the agent is created.
  const llmConfigsQuery = useQuery({
    queryKey: LLM_CONFIGS_QUERY_KEY,
    queryFn: fetchLlmConfigsList,
    enabled: !!org,
  });
  const llmConfigs = llmConfigsQuery.data ?? [];
  const hasKeys = llmConfigs.length > 0;
  function retryCleanup(name: string) {
    setRetrying(name);
    fetch(`/api/team/agent/${encodeURIComponent(name)}/retry-destroy`, { method: "POST" })
      .then((res) => res.json() as Promise<{ error?: string }>)
      .then((data) => {
        if (data.error) setActionError(data.error);
        return queryClient.invalidateQueries({ queryKey: TEAM_AGENTS_QUERY_KEY });
      })
      .catch(() => setActionError("Something went wrong — try again."))
      .finally(() => setRetrying(null));
  }

  if (sessionPending || orgPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }
  if (!org) {
    router.push("/org");
    return null;
  }

  // Task 6 step 3: primary pinned first, everything else in whatever order
  // the registry already returns (created_at ASC, per team-agents.ts).
  const sorted = agents
    ? [...agents].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    : null;

  // Only `active` agents count against the plan - the same predicate
  // apps/agent's planAgentCreation uses, so deleting one really does free a
  // slot and this page agrees with the server about that.
  //
  // `status` has an "archived" member that nothing anywhere ever writes
  // (9 Sep 2026): teardown goes 'active' -> 'destroying' -> row deleted.
  // There is no soft-archived resting state, so `=== "active"` and
  // `!== "archived"` happen to agree today - the first is the one that
  // stays correct if a real archive is ever built.
  const activeAgents = agents?.filter((a) => a.status === "active").length ?? 0;
  const maxAgents = teamPlan?.limits.maxAgents;
  const agentsCapped = maxAgents !== undefined && !isUnlimited(maxAgents);
  const atAgentLimit = agentsCapped && activeAgents >= maxAgents;

  return (
    <AppShell>
      <PageHeader
        eyebrow="What you ship"
        title="Agents"
        description="Each one runs on its own schedule, can work for days, and pauses for your approval. Publish one and it has its own page that anyone can use."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Refresh
            </Button>
            {/* The wizard moved to its own route (Sep 2026) - it creates a
                real, billable row partway through, so it needs a URL you can
                return to rather than a card wedged above the list of agents
                you already have. */}
            {atAgentLimit ? (
              <Button
                size="sm"
                disabled
                title={`This team's plan allows ${maxAgents} agents — delete one to add another.`}
              >
                + New agent
              </Button>
            ) : (
              <LinkButton href="/agents/new" size="sm">
                + New agent
              </LinkButton>
            )}
          </div>
        }
      />

      <PageBody>
      {agentsCapped && (
        <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
          {activeAgents} of {maxAgents} agents used
          {atAgentLimit && " — delete one to add another"}.
        </p>
      )}
      {(error || actionError) && (
        <p role="alert" className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {actionError ?? error}
        </p>
      )}
      {!sorted && !error && <SkeletonCardGrid count={3} />}
      {sorted?.length === 0 && (
        <EmptyState
          title="No agents yet"
          message="An agent is a job that keeps running after you close the terminal — on a schedule, a webhook, an email, a Slack message, or a hand-off from your coding agent. Setup takes about two minutes."
          action={
            hasKeys ? (
              <LinkButton href="/agents/new">+ New agent</LinkButton>
            ) : (
              <LinkButton href="/onboarding">Add your keys</LinkButton>
            )
          }
        />
      )}

      {sorted && sorted.length > 0 && (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sorted?.map((a) => {
          // Task 6 step 6: a row mid-teardown gets a "Retry cleanup" action
          // instead of its normal card body - it isn't safe to link into
          // /agents/:name for a row this state (its DO may not exist).
          if (a.status === "destroying") {
            return (
              <Card key={a.name} className="border-warn-line p-6">
                <p className="font-sans text-lg font-bold">{a.displayName}</p>
                <p className="mb-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                  {a.name}
                </p>
                <Badge tone="wait" className="mb-4">
                  Cleanup stuck
                </Badge>
                <p className="mb-4 text-[13px] leading-relaxed text-foreground/70">
                  This agent didn&apos;t finish being torn down. Its record is safe, but the
                  teardown needs to be retried.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={retrying === a.name}
                  onClick={() => retryCleanup(a.name)}
                >
                  {retrying === a.name ? "Retrying…" : "Retry cleanup"}
                </Button>
              </Card>
            );
          }

          return (
            <Card key={a.name} hover className="p-6">
              {/* Chat entry point moved to /chat itself (its own agent-picker
                  cards, same shape as this one) - this card's only action is
                  now editing the agent's config, not also starting a chat. */}
              <button
                onClick={() => router.push(`/agents/${encodeURIComponent(a.name)}`)}
                className="w-full text-left"
              >
                <div className="mb-1 flex items-center gap-2">
                  <p className="font-sans text-lg font-bold">{a.displayName}</p>
                  {a.isPrimary && <Badge tone="neutral">Primary</Badge>}
                </div>
                <p className="mb-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                  {a.name}
                </p>
                {/* What it is FOR, in the builder’s own words, above what it
                    is made of. The card used to open with a task count, which
                    describes the machinery rather than the product - fine for
                    a fleet of internal workers, useless for deciding which of
                    five vertical agents this one is. Sans, not mono: it is a
                    sentence. */}
                {a.purpose && (
                  <p className="mb-3 line-clamp-2 text-[13px] leading-relaxed text-foreground/70">
                    {a.purpose}
                  </p>
                )}
                <p className="font-mono text-xs text-foreground/70">
                  {a.taskCount} {a.taskCount === 1 ? "task" : "tasks"}
                  {a.scheduleSummary ? ` · ${a.scheduleSummary}` : ""}
                </p>
                {/* The half of this product that had no surface anywhere: the
                    people on the other side. An agent with no runs says so
                    plainly rather than hiding the row - "nobody has used this"
                    is the most actionable state on the page. */}
                <p className="mt-2 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                  {a.runCount === 0
                    ? `No runs in ${USAGE_WINDOW_DAYS} days`
                    : `${a.runCount} ${a.runCount === 1 ? "run" : "runs"} · ${a.endUserCount} ${
                        a.endUserCount === 1 ? "user" : "users"
                      } · ${USAGE_WINDOW_DAYS}d`}
                </p>
                {a.currentStage && (
                  <Badge tone="wait" className="mt-3">
                    {a.currentStage}
                  </Badge>
                )}
              </button>
            </Card>
          );
        })}
      </div>
      )}
      </PageBody>
    </AppShell>
  );
}
