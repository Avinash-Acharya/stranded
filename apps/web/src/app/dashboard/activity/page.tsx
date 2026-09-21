"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import { Activity, Check, Wrench } from "lucide-react";
import { EndUserShell } from "@/components/app/end-user-shell";
import { EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { LocalTime } from "@/components/app/local-time";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  MY_AGENTS_QUERY_KEY,
  fetchMyAgents,
  fetchMyRuns,
  fetchMyToolCalls,
  type MyRun,
  type MyToolCall,
} from "@/lib/my-agents-client";
import { customerAgentHref } from "@/lib/customer-nav";

// WHAT EVERY AGENT HAS DONE FOR THIS PERSON, in one feed (15 Sep 2026).
//
// The customer-side counterpart to the builder's `/activity`, and a
// deliberately thinner thing. The builder's feed is `activity_log`: it carries
// the TEXT of every turn, is scoped to a team rather than to a person, and is
// the operational record its owner needs. This is `run_outcomes` - what ran,
// when, how it started, whether it worked, how many tokens it cost - and it
// stores no turn text at all.
//
// That is not a limitation worked around; it is why this feed is safe to build
// at all. Filtering the builder's log per end user would mean one predicate
// standing between one customer and another's conversation, forever. The table
// that has an `end_user_id` column is the one a customer's own record was
// always supposed to come from.
//
// One query per team rather than per agent - the route already spans a whole
// team's agents when no `agent` is given, so a customer with four agents from
// one operator pays one request, not four.

export default function DashboardActivityPage() {
  const { data: teams, isPending } = useQuery({
    queryKey: MY_AGENTS_QUERY_KEY,
    queryFn: fetchMyAgents,
  });

  const runQueries = useQueries({
    queries: (teams ?? []).map((team) => ({
      queryKey: ["my-runs", team.slug],
      queryFn: () => fetchMyRuns(team.slug),
    })),
  });

  // Merged and re-sorted across operators: this is one person's week, and
  // which builder happened to run a given turn is a column, not a heading.
  const rows: Array<MyRun & { teamSlug: string; teamName: string; agentLabel: string }> = [];
  (teams ?? []).forEach((team, i) => {
    for (const run of runQueries[i]?.data ?? []) {
      const agent = team.agents.find((a) => a.name === run.agentName);
      rows.push({
        ...run,
        teamSlug: team.slug,
        teamName: team.name,
        agentLabel: agent?.displayName ?? run.agentName,
      });
    }
  });
  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // WHAT THE AGENTS DID, as opposed to that they ran (21 Sep 2026). The trust
  // doc's §5 control: an agent's published instructions are a claim about
  // what it is for, and this is the record of what it actually touched, shown
  // to the person whose accounts it touched. Same fan-out shape as the runs
  // above and the same degradation - one operator being unreachable costs
  // that operator's rows, not the page.
  const toolQueries = useQueries({
    queries: (teams ?? []).map((team) => ({
      queryKey: ["my-tool-calls", team.slug],
      queryFn: () => fetchMyToolCalls(team.slug),
    })),
  });

  const toolCalls: Array<MyToolCall & { teamName: string; agentLabel: string }> = [];
  (teams ?? []).forEach((team, i) => {
    for (const call of toolQueries[i]?.data ?? []) {
      const agent = team.agents.find((a) => a.name === call.agentName);
      toolCalls.push({
        ...call,
        teamName: team.name,
        agentLabel: agent?.displayName ?? call.agentName,
      });
    }
  });
  toolCalls.sort((a, b) => b.at.localeCompare(a.at));

  const loading = isPending || runQueries.some((q) => q.isPending);

  return (
    <EndUserShell>
      <PageHeader
        eyebrow="Your account"
        title="Activity"
        description="Every time one of your agents ran — whether you started it, a schedule did, or your coding agent did."
      />

      <PageBody>
        {loading && <Skeleton className="h-64 w-full" />}

        {!loading && toolCalls.length > 0 && (
          <div className="mb-8">
            <SectionHeader label="What they did" count={toolCalls.length} />
            <p className="mb-3 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
              Every tool one of your agents used while working for you. We record which tool and
              when &mdash; never what it was given or what came back, because that is your
              content and this page is not the place to keep it.
            </p>
            <Card className="divide-y p-0">
              {toolCalls.slice(0, 50).map((call) => (
                <div key={call.id} className="flex items-baseline justify-between gap-4 px-4 py-3">
                  <div className="flex min-w-0 items-baseline gap-3">
                    <Wrench
                      className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="font-mono text-[13px]">{call.toolName}</span>
                    <span className="truncate text-[13px] text-muted-foreground">
                      {call.agentLabel} &middot; {call.teamName}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-baseline gap-4">
                    {!call.ok && <span className="font-mono text-xs text-err">Refused</span>}
                    <span className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                      <LocalTime value={call.at} relative />
                    </span>
                  </div>
                </div>
              ))}
            </Card>
          </div>
        )}

        {!loading && rows.length > 0 && <SectionHeader label="Runs" count={rows.length} />}

        {!loading && rows.length === 0 && (
          <EmptyState
            title="Nothing has run yet"
            message="Once you talk to an agent — or one of them runs on a schedule for you — every turn shows up here with what it cost and whether it worked."
            icon={<Activity className="h-8 w-8" />}
            action={<LinkButton href="/dashboard">Your agents</LinkButton>}
          />
        )}

        {!loading && rows.length > 0 && (
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[620px] text-left">
              <thead>
                <tr className="border-b-2 border-foreground dark:border-b">
                  {["When", "Agent", "Operator", "Started by", "Result", "Tokens"].map((h) => (
                    <th
                      key={h}
                      className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 100).map((run, i) => (
                  <tr key={i} className="border-b border-border last:border-0">
                    {/* Relative reads faster in a feed, and the exact local
                        time is one hover away rather than nowhere - which is
                        what it was. `run_outcomes.created_at` is UTC with no
                        marker on it, so this is also the row that would have
                        been hours wrong had it simply been printed. */}
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                      <LocalTime value={run.createdAt} relative />
                    </td>
                    <td className="px-4 py-3 text-[13px]">
                      <a
                        href={customerAgentHref(run.teamSlug, run.agentName, "activity")}
                        className="underline underline-offset-2 hover:text-foreground"
                      >
                        {run.agentLabel}
                      </a>
                    </td>
                    <td className="px-4 py-3 text-[13px] text-muted-foreground">{run.teamName}</td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {TRIGGER_LABELS[run.kind] ?? run.kind}
                    </td>
                    <td className="px-4 py-3">
                      {run.status === "completed" ? (
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-ok">
                          <Check className="h-3 w-3" aria-hidden />
                          Done
                        </span>
                      ) : (
                        <span className="font-mono text-xs text-err">
                          {run.status === "error" ? "Failed" : "Stopped"}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-muted-foreground">
                      {run.totalTokens?.toLocaleString() ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        {!loading && rows.length > 0 && (
          <p className="mt-4 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
            What was actually said in each of these lives in the agent&rsquo;s own chat, not here.
            Token counts are shown because an agent runs on its operator&rsquo;s model key — what
            they charge you for it, if anything, is between you and them.
          </p>
        )}
      </PageBody>
    </EndUserShell>
  );
}

// The same map as the per-agent page's, in the same words. Kept in both rather
// than shared through a third module: it is six strings of copy, and a "shared
// label constants" file is how copy stops being reviewed as copy.
const TRIGGER_LABELS: Record<string, string> = {
  chat: "You, in chat",
  mcp: "Your coding agent",
  schedule: "On a schedule",
  webhook: "A webhook",
  email: "An email",
  slack: "Slack",
  approved: "An approved run",
};
