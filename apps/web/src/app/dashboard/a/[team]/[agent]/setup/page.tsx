"use client";

import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plug } from "lucide-react";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { ConnectionRows } from "@/components/app/end-user-connections";
import { EndUserSchedules } from "@/components/app/end-user-schedules";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchMyConnections, myConnectionsKey } from "@/lib/my-agents-client";

// WHAT THIS AGENT NEEDS FROM YOU, AND WHAT YOU CAN MAKE IT DO UNASKED.
//
// Split out of the single scrolling `/dashboard/a/<team>/<agent>` page
// (17 Sep 2026) that used to stack connections, schedules and history under
// the conversation's absence. Two of those three belong together and the third
// does not: connecting an account and arming a schedule are both things you
// DO, and the schedule is worth nothing until the accounts it runs on are
// connected - so they share a page, in that order. History is reading, and it
// has its own tab.
//
// The schedules section renders nothing at all unless this agent's operator
// granted `end_user_schedules` - see that component for why a greyed-out
// control would be worse than no control. That is also why there is no
// "Schedule" row in the sidebar: a nav row that leads to "your operator does
// not offer this" is the same upsell wearing a different hat.

export default function CustomerAgentSetupPage() {
  const params = useParams<{ team: string; agent: string }>();
  const team = params.team;
  const agentName = params.agent;
  const queryClient = useQueryClient();

  const connectionsQuery = useQuery({
    queryKey: myConnectionsKey(team, agentName),
    queryFn: () => fetchMyConnections(team, agentName),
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
    <CustomerAgentShell team={team} agent={agentName} pendingConnections={pending}>
      <PageHeader
        eyebrow="This agent"
        title="Setup"
        description="The accounts this agent signs in as, and the work you can have it do without asking."
      />

      <PageBody>
        <section className="mb-10">
          <SectionHeader
            label="Accounts you have connected"
            count={connectionsQuery.data?.connections.length}
            action={
              pending > 0 ? (
                <Badge tone="wait">{pending} to connect</Badge>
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

        <EndUserSchedules team={team} agent={agentName} />
      </PageBody>
    </CustomerAgentShell>
  );
}
