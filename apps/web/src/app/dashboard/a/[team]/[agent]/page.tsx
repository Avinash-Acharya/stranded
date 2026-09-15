"use client";

import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Check, Plug } from "lucide-react";
import { EndUserShell } from "@/components/app/end-user-shell";
import { EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { ConnectionRows } from "@/components/app/end-user-connections";
import { EndUserSchedules } from "@/components/app/end-user-schedules";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  MY_AGENTS_QUERY_KEY,
  fetchMyAgents,
  fetchMyConnections,
  fetchMyRuns,
  myConnectionsKey,
  relativeTime,
} from "@/lib/my-agents-client";

// ONE AGENT, FROM THE CUSTOMER'S SIDE (15 Sep 2026) - the mirror of the
// builder's `/agents/[name]`, and deliberately about a third of it.
//
// The builder's page edits a DEFINITION: instructions, tools, model, schedules,
// knowledge, triggers, the public link. None of that is a customer's to touch,
// and showing it read-only would be worse than not showing it - it would read
// as something they could change if they looked harder.
//
// What a customer genuinely owns is the INSTANCE (pivot doc §8: "memory,
// schedules, triggers, connected accounts, docs - one per end-user per
// agent"), and the part of it that is theirs to manage is the connected
// accounts. So this page is three things: what the agent is, the accounts it
// needs from you, and what it has done for you. Everything else is a link to
// the conversation, which is where the agent is actually used.

export default function DashboardAgentPage() {
  const params = useParams<{ team: string; agent: string }>();
  const team = params.team;
  const agentName = params.agent;
  const queryClient = useQueryClient();

  const { data: teams } = useQuery({ queryKey: MY_AGENTS_QUERY_KEY, queryFn: fetchMyAgents });
  const teamRow = teams?.find((t) => t.slug === team);
  const agent = teamRow?.agents.find((a) => a.name === agentName);

  const connectionsQuery = useQuery({
    queryKey: myConnectionsKey(team, agentName),
    queryFn: () => fetchMyConnections(team, agentName),
  });

  const runsQuery = useQuery({
    queryKey: ["my-runs", team, agentName],
    queryFn: () => fetchMyRuns(team, agentName),
  });

  const mutation = useMutation({
    mutationFn: async (input: { id: string; action: "connect" | "disconnect" }) => {
      const res = await fetch("/api/me/connections", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ team, agent: agentName, ...input }),
      });
      const body = (await res.json()) as { error?: string; authUrl?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "That did not work.");
      return body;
    },
    onSuccess: (body) => {
      // An OAuth vendor answers with a consent URL rather than a finished
      // connection. Sending the browser there is the whole flow - the agent
      // Worker's own callback route brings them back to
      // /dashboard/connections, because the team SLUG is not knowable from
      // inside the Durable Object that configures that redirect.
      if (body.authUrl) {
        window.location.href = body.authUrl;
        return;
      }
      void queryClient.invalidateQueries({ queryKey: myConnectionsKey(team, agentName) });
    },
  });

  const pending = connectionsQuery.data?.pending ?? 0;

  return (
    <EndUserShell pendingConnections={pending}>
      <PageHeader
        eyebrow={teamRow ? `Run by ${teamRow.name}` : "Your agent"}
        title={agent?.displayName ?? agentName}
        description={agent?.purpose ?? agent?.description ?? undefined}
        action={
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/dashboard" variant="ghost" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              All agents
            </LinkButton>
            <LinkButton href={`/${team}/${agentName}`} size="sm">
              Open chat
            </LinkButton>
          </div>
        }
      />

      <PageBody>
        {agent?.suspended && (
          <p
            role="alert"
            className="mb-6 flex items-start gap-2 rounded-lg border border-err-line bg-err-soft px-4 py-3 text-[13px] leading-relaxed text-err"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              This agent has been suspended and is not currently available. Its operator can tell
              you more — Stranded does not pass on the reason.
            </span>
          </p>
        )}

        {/* ------------------------------------------------ your connections */}
        <section className="mb-10">
          <SectionHeader
            label="Accounts you have connected"
            count={connectionsQuery.data?.connections.length}
            action={
              pending > 0 ? (
                <Badge tone="wait">
                  {pending} to connect
                </Badge>
              ) : connectionsQuery.data ? (
                <Badge tone="ok" dot>
                  All set
                </Badge>
              ) : null
            }
          />
          <p className="mb-4 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
            This agent works on your behalf, so it signs in as you. Your accounts are stored
            encrypted and are never shared with the operator or with any other customer —
            disconnect one here and Stranded throws its stored access away.
          </p>

          {connectionsQuery.isPending && <Skeleton className="h-28 w-full" />}
          {connectionsQuery.error && (
            <p role="alert" className="text-[13px] leading-relaxed text-err">
              {connectionsQuery.error instanceof Error
                ? connectionsQuery.error.message
                : "Could not load your connections."}
            </p>
          )}
          {connectionsQuery.data && connectionsQuery.data.connections.length === 0 && (
            <EmptyState
              title="Nothing to connect"
              message="This agent does not ask for access to any of your accounts. It runs entirely on what its operator set up."
              icon={<Plug className="h-8 w-8" />}
            />
          )}
          {connectionsQuery.data && connectionsQuery.data.connections.length > 0 && (
            <ConnectionRows
              connections={connectionsQuery.data.connections}
              onAction={(id, action) => mutation.mutate({ id, action })}
              busyId={mutation.isPending ? mutation.variables?.id : undefined}
              error={mutation.error instanceof Error ? mutation.error.message : null}
            />
          )}
        </section>

        {/* -------------------------------------------------- your schedules */}
        {/* Renders nothing unless this agent's operator switched customer
            schedules on - see the component. Placed after connections because
            a schedule is worth nothing until the accounts it needs are
            connected, and before usage because it is something to DO rather
            than something to read. */}
        <EndUserSchedules team={team} agent={agentName} />

        {/* ------------------------------------------------------ your usage */}
        <section>
          <SectionHeader label="What it has done for you" />
          {/* Deliberately counts and timings, never transcripts. These rows
              come from `run_outcomes`, which stores no turn text at all - the
              conversation lives in the chat, which is where it belongs. */}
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
                      {["When", "Started by", "Result", "Tokens"].map((h) => (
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
                    {runsQuery.data.slice(0, 10).map((run, i) => (
                      <tr key={i} className="border-b border-border last:border-0">
                        <td className="py-2 font-mono text-xs">{relativeTime(run.createdAt)}</td>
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
              Token counts, not a price. This agent runs on its operator&rsquo;s own model key,
              and what they charge you — if anything — is between you and them.
            </p>
          </Card>
        </section>
      </PageBody>
    </EndUserShell>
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
