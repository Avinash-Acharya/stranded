"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { LocalTime } from "@/components/app/local-time";
import { RunRating } from "@/components/app/run-rating";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  MY_AGENTS_QUERY_KEY,
  fetchMyAgents,
  fetchMyRuns,
  relativeTime,
} from "@/lib/my-agents-client";

// WHAT THIS AGENT HAS DONE FOR YOU - counts and timings, never transcripts.
//
// These rows come from `run_outcomes`, which stores no turn text at all. That
// is not an omission to fix later: a customer's conversation is theirs, it is
// deliberately absent from the team-scoped `activity_log` the operator reads
// (15 Sep 2026), and the place it does live is the chat tab, which is where it
// belongs. A history page that quoted it would put a copy somewhere the
// redaction rule does not reach.

export default function CustomerAgentActivityPage() {
  const params = useParams<{ team: string; agent: string }>();
  const team = params.team;
  const agentName = params.agent;

  const { data: teams } = useQuery({ queryKey: MY_AGENTS_QUERY_KEY, queryFn: fetchMyAgents });
  const agent = teams?.find((t) => t.slug === team)?.agents.find((a) => a.name === agentName);

  const runsQuery = useQuery({
    queryKey: ["my-runs", team, agentName],
    queryFn: () => fetchMyRuns(team, agentName),
  });

  return (
    <CustomerAgentShell team={team} agent={agentName}>
      <PageHeader
        eyebrow="This agent"
        title="Activity"
        description="Every run this agent has made for you — from the chat, from your schedules, and from your editor."
      />

      <PageBody>
        <SectionHeader label="Your runs" />
        <Card className="p-5">
          <div className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Runs" value={agent ? String(agent.runCount) : "—"} />
            <Stat label="Errors" value={agent ? String(agent.errorCount) : "—"} />
            <Stat label="Last used" value={relativeTime(agent?.lastRunAt ?? null)} />
            <Stat
              label="Access"
              value={agent?.entitlement === "revoked" ? "Revoked" : "Active"}
            />
          </div>

          {runsQuery.isPending && <Skeleton className="h-24 w-full" />}
          {runsQuery.error && (
            <p role="alert" className="text-[13px] leading-relaxed text-err">
              {runsQuery.error instanceof Error
                ? runsQuery.error.message
                : "Could not load your runs."}
            </p>
          )}
          {runsQuery.data && runsQuery.data.length === 0 && (
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Nothing yet. Open the chat and ask it something.
            </p>
          )}
          {runsQuery.data && runsQuery.data.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left">
                <thead>
                  <tr className="border-b border-border">
                    {["When", "Started by", "Result", "Tokens", "Any good?"].map((h) => (
                      <th
                        key={h}
                        className="pb-2 font-mono text-[10px] font-bold uppercase tracking-widest text-muted-foreground"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {runsQuery.data.slice(0, 25).map((run) => (
                    <tr key={run.runId} className="border-b border-border last:border-0">
                      <td className="py-2 font-mono text-xs">
                        <LocalTime value={run.createdAt} relative />
                      </td>
                      <td className="py-2 font-mono text-xs text-muted-foreground">
                        {TRIGGER_LABELS[run.kind] ?? run.kind}
                      </td>
                      <td className="py-2">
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
                      <td className="py-2 font-mono text-xs tabular-nums text-muted-foreground">
                        {run.totalTokens?.toLocaleString() ?? "—"}
                      </td>
                      {/* Offered only on a run that produced something to
                          judge. Asking whether a crashed run was any good
                          is asking the wrong question of the wrong person -
                          the failure is already recorded, and a thumbs-down
                          on it would double-count the same fact. */}
                      <td className="py-2">
                        {run.status === "completed" ? (
                          <RunRating team={team} runId={run.runId} rating={run.rating} />
                        ) : (
                          <span className="font-mono text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
            Rating a run tells its operator whether their agent is doing the job — they see the
            totals across everyone, never which run was yours or what you asked. Press the same
            thumb again to take it back.
          </p>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            Token counts, not a price. This agent runs on its operator&rsquo;s own model key, and
            what they charge you — if anything — is between you and them.
          </p>
        </Card>
      </PageBody>
    </CustomerAgentShell>
  );
}

// The seven ways a turn can start, in words a customer would use. The raw
// values are the agent Worker's own trigger kinds; "mcp" is the one most worth
// translating, since to the person reading it that means "from my editor".
const TRIGGER_LABELS: Record<string, string> = {
  chat: "You, in chat",
  mcp: "Your coding agent",
  schedule: "On a schedule",
  webhook: "A webhook",
  email: "An email",
  slack: "Slack",
  approved: "An approved run",
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
        {label}
      </p>
      <p className="font-mono text-xl font-bold text-foreground">{value}</p>
    </div>
  );
}
